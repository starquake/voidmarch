package server

import (
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"mime"
	"net/http"
	"path"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/starquake/voidmarch/internal/handlers"
)

// WriteTimeout is how long a response may take to send. A static file's
// time starts once the file is ready: gzipping one the first time can take
// longer than that on a busy machine (#532). A slow link behind a proxy on
// the same machine, as Caddy is, doesn't cut a file off: Linux takes each
// file whole at once (pinned by
// TestStatic_EveryFileIsTakenAtOnceSoASlowLinkCantCutItOff).
const WriteTimeout = 10 * time.Second

const (
	etagBytes = 16
	// unlisted is the quality of a coding Accept-Encoding does not name.
	unlisted    = -1.0
	float64Bits = 64
	// errReadingFile wraps a failed read of a static file.
	errReadingFile = "error reading %q: %w"
)

// compressible reports whether the named file is worth gzipping; images,
// audio and fonts are compressed already.
func compressible(name string) bool {
	switch path.Ext(name) {
	case ".css", ".html", ".js", ".json", ".wasm":
		return true
	default:
		return false
	}
}

// The Cache-Control values the files are served with.
const (
	// revalidate is for a URL whose file can change: the browser asks first.
	revalidate = "no-cache"
	// forGood is for a URL naming its file's hash, whose file never changes.
	forGood = "public, max-age=31536000, immutable"
)

// indexFile is the page, which links every file by its hash.
const indexFile = "index.html"

// staticFiles serves the web client. A URL whose ?v= is its file's hash
// (#470) is cached for good; everything else, index.html included,
// revalidates cheaply against a content-hash ETag. It gzips the text and wasm
// for browsers that accept it.
type staticFiles struct {
	fsys  fs.FS
	fixed bool
	info  sync.Map
	// linked names the files by their hashes, once.
	linked func() (*links, error)
	// served is fsys as it is, directories included, for hashing.
	served fs.FS
}

// fileInfo is what serving a file takes beyond the file itself.
type fileInfo struct {
	// hash is the hex content hash the ETags are made of.
	hash    string
	modTime time.Time
	// body is what is served in place of the file, when that differs from it.
	body []byte
	// gzipped is the file gzipped, or nil when that would not shrink it.
	gzipped []byte
	// scriptSource is the CSP source the page's import map needs, if any.
	scriptSource string
}

// newStaticFiles serves fsys. fixed is for files that never change, the
// embedded ones: they are hashed once, each file's gzip is kept once made, and
// a URL naming a file's hash is cached for good. Files that can change under a
// running server always revalidate, and are hashed again for every page.
func newStaticFiles(fsys fs.FS, fixed bool) *staticFiles {
	registerTypes()

	return &staticFiles{
		fsys:   noDirFS{fsys},
		fixed:  fixed,
		linked: sync.OnceValues(func() (*links, error) { return linkFiles(fsys) }),
		served: fsys,
	}
}

// links names the files by their hashes: once for files that never change,
// and afresh otherwise.
func (s *staticFiles) links() (*links, error) {
	if s.fixed {
		return s.linked()
	}

	return linkFiles(s.served)
}

// build is the id of the client the page carries (#462), or empty when the
// files can change under the running server, or can't be linked.
func (s *staticFiles) build() string {
	if !s.fixed {
		return ""
	}
	l, err := s.links()
	if err != nil {
		return ""
	}

	return l.build
}

// cachedForGood reports whether a URL naming hash for the named file is never
// to be asked about again: hash is the file's own, and the file never
// changes. An older hash, from a page open across a deploy, gets today's
// file to revalidate.
func (s *staticFiles) cachedForGood(name, hash string) bool {
	if !s.fixed || hash == "" {
		return false
	}
	l, err := s.links()

	return err == nil && l.hashes[name] == hash
}

// registerTypes adds the audio and font types missing from Go's built-in
// table; the distroless image has no system MIME database to fall back on.
func registerTypes() {
	_ = mime.AddExtensionType(".ogg", "audio/ogg")
	_ = mime.AddExtensionType(".mp3", "audio/mpeg")
	_ = mime.AddExtensionType(".woff2", "font/woff2")
}

// serve writes the named file, gzipped when it pays and the request accepts
// it, or a 404 when it does not exist. hash is the hash its URL names, or
// empty for a plain URL.
func (s *staticFiles) serve(w http.ResponseWriter, r *http.Request, name, hash string) {
	if !fs.ValidPath(name) {
		http.NotFound(w, r)

		return
	}

	w.Header().Set("Cache-Control", revalidate)
	info, err := s.fileInfo(name)
	// A writer that has no deadline to move, such as a test's recorder, refuses.
	_ = http.NewResponseController(w).SetWriteDeadline(time.Now().Add(WriteTimeout))
	if err != nil {
		if !errors.Is(err, fs.ErrNotExist) {
			handlers.LoggerFromContext(r.Context()).
				ErrorContext(r.Context(), "error preparing static file",
					slog.String("file", name), slog.Any("err", err))
		}
		// Its error page, a 404 for a missing file or a directory, or else
		// the file as it is.
		//nolint:gosec // name passed fs.ValidPath above, and fsys is rooted.
		http.ServeFileFS(w, r, s.fsys, name)

		return
	}
	if s.cachedForGood(name, hash) {
		w.Header().Set("Cache-Control", forGood)
	}
	if info.scriptSource != "" {
		w.Header().Set("Content-Security-Policy", contentSecurityPolicy(info.scriptSource))
	}

	if info.gzipped != nil {
		w.Header().Add("Vary", "Accept-Encoding")
		if acceptsGzip(r.Header) {
			// Different bytes from the file, so a different ETag.
			w.Header().Set("ETag", `"`+info.hash+`-gz"`)
			http.ServeContent(
				encodingWriter{ResponseWriter: w, encoding: "gzip"},
				r,
				name,
				info.modTime,
				bytes.NewReader(info.gzipped),
			)

			return
		}
	}

	w.Header().Set("ETag", `"`+info.hash+`"`)
	if info.body != nil {
		http.ServeContent(w, r, name, info.modTime, bytes.NewReader(info.body))

		return
	}
	//nolint:gosec // name passed fs.ValidPath above, and fsys is rooted.
	http.ServeFileFS(w, r, s.fsys, name)
}

// fileInfo hashes the named file and gzips it when its type is compressible;
// the page and the stylesheets have their links hashed first.
func (s *staticFiles) fileInfo(name string) (*fileInfo, error) {
	if cached, ok := s.info.Load(name); ok {
		if info, isInfo := cached.(*fileInfo); isInfo {
			return info, nil
		}
	}

	f, err := s.fsys.Open(name)
	if err != nil {
		return nil, fmt.Errorf("error opening %q: %w", name, err)
	}
	defer func() { _ = f.Close() }()

	stat, err := f.Stat()
	if err != nil {
		return nil, fmt.Errorf(errReadingFile, name, err)
	}
	data, err := io.ReadAll(f)
	if err != nil {
		return nil, fmt.Errorf(errReadingFile, name, err)
	}

	info := &fileInfo{modTime: stat.ModTime()}
	if name == indexFile || path.Ext(name) == ".css" {
		var l *links
		if l, err = s.links(); err != nil {
			return nil, fmt.Errorf("error linking %q: %w", name, err)
		}
		if body, ok := l.bodies[name]; ok {
			data = body
			info.body = body
		}
		if name == indexFile {
			info.scriptSource = l.scriptSource
		}
	}
	sum := sha256.Sum256(data)
	info.hash = hex.EncodeToString(sum[:etagBytes])
	if compressible(name) {
		gzipped, err := gzipBytes(data)
		if err != nil {
			return nil, fmt.Errorf("error compressing %q: %w", name, err)
		}
		if len(gzipped) < len(data) {
			info.gzipped = gzipped
		}
	}

	if s.fixed {
		s.info.Store(name, info)
	}

	return info, nil
}

// gzipBytes returns data gzipped at the best compression, as it is done once
// per file.
func gzipBytes(data []byte) ([]byte, error) {
	var buf bytes.Buffer
	zw, err := gzip.NewWriterLevel(&buf, gzip.BestCompression)
	if err != nil {
		return nil, fmt.Errorf("error creating gzip writer: %w", err)
	}
	if _, err = zw.Write(data); err != nil {
		return nil, fmt.Errorf("error writing gzip: %w", err)
	}
	if err = zw.Close(); err != nil {
		return nil, fmt.Errorf("error closing gzip: %w", err)
	}

	return buf.Bytes(), nil
}

// acceptsGzip reports whether a request's Accept-Encoding allows gzip: named,
// or as x-gzip, with a q above 0, or else covered by a "*" with one.
func acceptsGzip(header http.Header) bool {
	gzipQ, anyQ := unlisted, unlisted
	for _, value := range header.Values("Accept-Encoding") {
		for coding := range strings.SplitSeq(value, ",") {
			name, params, _ := strings.Cut(coding, ";")
			switch strings.ToLower(strings.TrimSpace(name)) {
			case "gzip", "x-gzip":
				gzipQ = quality(params)
			case "*":
				anyQ = quality(params)
			default:
			}
		}
	}
	if gzipQ != unlisted {
		return gzipQ > 0
	}

	return anyQ > 0
}

// quality is the q parameter of an Accept-Encoding entry: 1 when it has none,
// 0 when it is malformed.
func quality(params string) float64 {
	for param := range strings.SplitSeq(params, ";") {
		key, value, _ := strings.Cut(param, "=")
		if strings.EqualFold(strings.TrimSpace(key), "q") {
			q, err := strconv.ParseFloat(strings.TrimSpace(value), float64Bits)
			if err != nil {
				return 0
			}

			return q
		}
	}

	return 1
}

// encodingWriter sets Content-Encoding on a 200 or 206 only as its status is
// written: [http.ServeContent] leaves out Content-Length when the header is set
// before it runs, and Phaser's loader shows no progress without one (#227).
type encodingWriter struct {
	http.ResponseWriter

	encoding string
}

// WriteHeader adds the encoding to a response that carries the encoded body.
func (w encodingWriter) WriteHeader(code int) {
	if code == http.StatusOK || code == http.StatusPartialContent {
		w.Header().Set("Content-Encoding", w.encoding)
	}
	w.ResponseWriter.WriteHeader(code)
}

// Unwrap returns the wrapped writer, for [http.ResponseController].
func (w encodingWriter) Unwrap() http.ResponseWriter {
	return w.ResponseWriter
}

// handleIndex serves the page, which revalidates.
func handleIndex(files *staticFiles) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		files.serve(w, r, indexFile, "")
	})
}

// handleStatic serves the file its path names, cached for good when its ?v=
// is the file's hash.
func handleStatic(files *staticFiles) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		files.serve(w, r, strings.TrimPrefix(r.URL.Path, "/"), r.URL.Query().Get("v"))
	})
}

// handleOldBuild serves the pattern's {file...} for a URL under a build's
// prefix, from a page open since before the files had hashes of their own
// (#238): today's file, to revalidate.
func handleOldBuild(files *staticFiles) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		files.serve(w, r, r.PathValue("file"), "")
	})
}

// noDirFS hides directories, so the file server never renders a listing.
type noDirFS struct {
	fs.FS
}

// errIsDir is returned when a directory is opened through noDirFS.
var errIsDir = errors.New("is a directory")

// Open opens the named file, failing with [fs.ErrNotExist] for directories.
func (n noDirFS) Open(name string) (fs.File, error) {
	f, err := n.FS.Open(name)
	if err != nil {
		return nil, fmt.Errorf("error opening %q: %w", name, err)
	}

	info, err := f.Stat()
	if err != nil {
		_ = f.Close()

		return nil, fmt.Errorf(errReadingFile, name, err)
	}
	if info.IsDir() {
		_ = f.Close()

		return nil, fmt.Errorf("%q: %w: %w", name, errIsDir, fs.ErrNotExist)
	}

	return f, nil
}
