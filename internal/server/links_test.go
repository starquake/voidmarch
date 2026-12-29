package server_test

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"maps"
	"net/http"
	"net/http/httptest"
	"regexp"
	"slices"
	"strings"
	"testing"
	"testing/fstest"

	. "github.com/starquake/voidmarch/internal/server"
)

// forGood is the Cache-Control of a file the browser never asks about again.
const forGood = "public, max-age=31536000, immutable"

// page links the files of linkFS the way index.html does, with a link to a
// file that doesn't exist and one elsewhere.
const page = `<script type="importmap">{"imports":{}}</script>` +
	`<link rel="preload" href="/static/fonts/a.woff2">` +
	`<link rel="stylesheet" href="/static/css/fonts.css">` +
	`<script src="/static/js/main.js"></script>` +
	`<img src="/static/img/missing.png"><a href="/elsewhere">`

// sheet links a font relatively, an image absolutely, and things that aren't
// static files.
const sheet = `@font-face{src:url("../fonts/a.woff2")}` +
	`.a{background:url('/static/img/ship.png')}` +
	`.b{background:url(data:image/png;base64,AAAA)}` +
	`.c{background:url(../img/missing.png)}` +
	`.d{background:url(/elsewhere.png)}`

// linkFS is gzipFS with a page, a font and a stylesheet that links it.
func linkFS() fstest.MapFS {
	fsys := gzipFS()
	fsys["index.html"] = &fstest.MapFile{Data: []byte(page)}
	fsys["fonts/a.woff2"] = &fstest.MapFile{Data: []byte("a font")}
	fsys["css/fonts.css"] = &fstest.MapFile{Data: []byte(sheet)}

	return fsys
}

// newLinkRoutes serves fsys's page and its files from the root, and the old
// build prefix, as the server does.
func newLinkRoutes(fsys fs.FS, fixed bool) http.Handler {
	files := NewStatic(fsys, fixed)
	mux := http.NewServeMux()
	mux.Handle("GET /{$}", HandleIndex(files))
	mux.Handle("GET /static/v/{build}/{file...}", HandleOldBuild(files))
	mux.Handle("GET /static/", http.StripPrefix("/static", HandleStatic(files)))

	return mux
}

func fileURLs(t *testing.T, fsys fs.FS) map[string]string {
	t.Helper()

	urls, err := FileURLs(fsys)
	if err != nil {
		t.Fatalf("FileURLs() error = %v", err)
	}

	return urls
}

// hashedURL matches a file's URL with its hash.
var hashedURL = regexp.MustCompile(`^/static/(.+)\?v=[0-9a-f]{16}$`)

func TestFileURLs(t *testing.T) {
	t.Parallel()

	urls := fileURLs(t, linkFS())
	wantNames := []string{
		"css/fonts.css",
		"css/tiny.css",
		"fonts/a.woff2",
		"img/ship.png",
		"js/main.js",
		"page.html",
		"wasm/sim.wasm",
	}
	if got, want := slices.Sorted(maps.Keys(urls)), wantNames; !slices.Equal(got, want) {
		t.Fatalf("FileURLs() names = %q, want %q (every file but the page)", got, want)
	}
	for name, url := range urls {
		match := hashedURL.FindStringSubmatch(url)
		if match == nil || match[1] != name {
			t.Errorf("URL of %s = %q, should match %s", name, url, hashedURL)
		}
	}
	if got, want := fileURLs(t, linkFS()), urls; !maps.Equal(got, want) {
		t.Errorf("FileURLs() of the same files = %q, want %q", got, want)
	}
}

func TestFileURLs_OnlyAChangedFileMoves(t *testing.T) {
	t.Parallel()

	before := fileURLs(t, linkFS())

	tests := []struct {
		name   string
		change func(fstest.MapFS)
		// wantMoved are the files whose URLs change.
		wantMoved []string
	}{
		{
			name:      "an image",
			change:    func(f fstest.MapFS) { f["img/ship.png"] = &fstest.MapFile{Data: []byte("another ship")} },
			wantMoved: []string{"css/fonts.css", "img/ship.png"},
		},
		{
			name:      "a font, and the stylesheet that links it",
			change:    func(f fstest.MapFS) { f["fonts/a.woff2"] = &fstest.MapFile{Data: []byte("another font")} },
			wantMoved: []string{"css/fonts.css", "fonts/a.woff2"},
		},
		{
			name:      "a module",
			change:    func(f fstest.MapFS) { f["js/main.js"] = &fstest.MapFile{Data: []byte("play()")} },
			wantMoved: []string{"js/main.js"},
		},
		{
			name:      "the page",
			change:    func(f fstest.MapFS) { f["index.html"] = &fstest.MapFile{Data: []byte("<p>new</p>")} },
			wantMoved: nil,
		},
		{
			name:      "a new file",
			change:    func(f fstest.MapFS) { f["audio/new.ogg"] = &fstest.MapFile{Data: []byte("new")} },
			wantMoved: nil,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			fsys := linkFS()
			tc.change(fsys)
			after := fileURLs(t, fsys)

			var moved []string
			for name, url := range before {
				if after[name] != url {
					moved = append(moved, name)
				}
			}
			slices.Sort(moved)
			if got, want := moved, tc.wantMoved; !slices.Equal(got, want) {
				t.Errorf("moved URLs = %q, want %q", got, want)
			}
		})
	}
}

// walkFailFS opens its files but cannot list them.
type walkFailFS struct{ fstest.MapFS }

var errWalk = errors.New("walk failed")

func (walkFailFS) ReadDir(string) ([]fs.DirEntry, error) { return nil, errWalk }

func TestFileURLs_Error(t *testing.T) {
	t.Parallel()

	_, err := FileURLs(walkFailFS{linkFS()})

	if got, want := err, errWalk; !errors.Is(got, want) {
		t.Errorf("FileURLs() error = %v, want %v", got, want)
	}
}

// importMap matches the page's import map.
var importMap = regexp.MustCompile(`<script type="importmap">([^<]*)</script>`)

func TestHandleIndex_LinksEveryFile(t *testing.T) {
	t.Parallel()

	fsys := linkFS()
	urls := fileURLs(t, fsys)

	for _, fixed := range []bool{true, false} {
		t.Run(fmt.Sprintf("fixed %t", fixed), func(t *testing.T) {
			t.Parallel()

			handler := newLinkRoutes(fsys, fixed)
			w := serveStatic(t, handler, http.MethodGet, "/", nil)

			if got, want := w.Code, http.StatusOK; got != want {
				t.Fatalf("status = %d, want %d", got, want)
			}
			body := w.Body.String()
			match := importMap.FindStringSubmatch(body)
			if match == nil {
				t.Fatalf("body = %q, should have an import map", body)
			}
			var imports struct {
				Imports map[string]string `json:"imports"`
			}
			if err := json.Unmarshal([]byte(match[1]), &imports); err != nil {
				t.Fatalf("json.Unmarshal(import map) error = %v", err)
			}
			wantImports := map[string]string{}
			for name, url := range urls {
				wantImports["/static/"+name] = url
			}
			if got, want := imports.Imports, wantImports; !maps.Equal(got, want) {
				t.Errorf("import map = %q, want %q", got, want)
			}

			wantRest := `<link rel="preload" href="` + urls["fonts/a.woff2"] + `">` +
				`<link rel="stylesheet" href="` + urls["css/fonts.css"] + `">` +
				`<script src="` + urls["js/main.js"] + `"></script>` +
				`<img src="/static/img/missing.png"><a href="/elsewhere">`
			if got, want := body[len(match[0]):], wantRest; got != want {
				t.Errorf("links = %q, want %q", got, want)
			}

			sum := sha256.Sum256([]byte(match[1]))
			source := "'sha256-" + base64.StdEncoding.EncodeToString(sum[:]) + "'"
			csp := w.Header().Get("Content-Security-Policy")
			want := "script-src 'self' 'wasm-unsafe-eval' " + source + ";"
			if !strings.Contains(csp, want) {
				t.Errorf("Content-Security-Policy = %q, should contain %q", csp, want)
			}
			if got, want := w.Header().Get("Cache-Control"), "no-cache"; got != want {
				t.Errorf("Cache-Control = %q, want %q", got, want)
			}

			again := serveStatic(t, handler, http.MethodGet, "/", http.Header{
				"If-None-Match": {w.Header().Get("ETag")},
			})
			if got, want := again.Code, http.StatusNotModified; got != want {
				t.Errorf("revalidated status = %d, want %d", got, want)
			}
		})
	}
}

func TestHandleIndex_NoImportMap(t *testing.T) {
	t.Parallel()

	fsys := linkFS()
	fsys["index.html"] = &fstest.MapFile{Data: []byte(`<script src="/static/js/main.js"></script>`)}

	w := serveStatic(t, newLinkRoutes(fsys, true), http.MethodGet, "/", nil)

	if got, want := w.Body.String(), `<script src="`+fileURLs(t, fsys)["js/main.js"]+`"></script>`; got != want {
		t.Errorf("body = %q, want %q", got, want)
	}
	if got := w.Header().Get("Content-Security-Policy"); got != "" {
		t.Errorf("Content-Security-Policy = %q, want none from the page", got)
	}
}

func TestHandleIndex_WithoutHashes(t *testing.T) {
	t.Parallel()

	w := serveStatic(t, newLinkRoutes(walkFailFS{linkFS()}, true), http.MethodGet, "/", nil)

	if got, want := w.Code, http.StatusOK; got != want {
		t.Fatalf("status = %d, want %d", got, want)
	}
	if got, want := w.Body.String(), page; got != want {
		t.Errorf("body = %q, want the page as it is, %q", got, want)
	}
	if got, want := w.Header().Get("Cache-Control"), "no-cache"; got != want {
		t.Errorf("Cache-Control = %q, want %q", got, want)
	}
}

func TestHandleIndex_WithoutHashesLogs(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name      string
		path      string
		wantLines int
		wantLogs  []string
	}{
		{
			name:      "the page",
			path:      "/",
			wantLines: 1,
			wantLogs:  []string{"level=ERROR", "file=index.html", "walk failed"},
		},
		{name: "a missing file", path: "/static/js/missing.js", wantLines: 0},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			var logs bytes.Buffer
			logger := slog.New(slog.NewTextHandler(&logs, nil))
			req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, tc.path, nil)
			RequestLogger(
				logger,
				newLinkRoutes(walkFailFS{linkFS()}, true),
			).ServeHTTP(httptest.NewRecorder(), req)

			for _, want := range tc.wantLogs {
				if got := logs.String(); !strings.Contains(got, want) {
					t.Errorf("logs = %q, should contain %q", got, want)
				}
			}
			if got, want := strings.Count(logs.String(), "\n"), tc.wantLines; got != want {
				t.Errorf("logged %d lines %q, want %d", got, logs.String(), want)
			}
		})
	}
}

func TestHandleStatic_SheetLinksItsFiles(t *testing.T) {
	t.Parallel()

	fsys := linkFS()
	urls := fileURLs(t, fsys)

	w := serveStatic(t, newLinkRoutes(fsys, true), http.MethodGet, urls["css/fonts.css"], nil)

	want := `@font-face{src:url("` + urls["fonts/a.woff2"] + `")}` +
		`.a{background:url("` + urls["img/ship.png"] + `")}` +
		`.b{background:url(data:image/png;base64,AAAA)}` +
		`.c{background:url(../img/missing.png)}` +
		`.d{background:url(/elsewhere.png)}`
	if got := w.Body.String(); got != want {
		t.Errorf("body = %q, want %q", got, want)
	}
	if got, want := w.Header().Get("Cache-Control"), forGood; got != want {
		t.Errorf("Cache-Control = %q, want %q", got, want)
	}
}

func TestHandleStatic_Hashed(t *testing.T) {
	t.Parallel()

	urls := fileURLs(t, linkFS())
	old := func(name string) string {
		return strings.SplitN(urls[name], "?", 2)[0] + "?v=" + strings.Repeat("0", 16)
	}

	tests := []struct {
		name       string
		fixed      bool
		path       string
		accept     string
		wantStatus int
		wantCache  string
		wantVary   string
		// wantFile is the file the body is, gunzipped when gzipped.
		wantFile     string
		wantEncoding string
	}{
		{
			name:         "its own hash, gzipped",
			fixed:        true,
			path:         urls["js/main.js"],
			accept:       "gzip",
			wantStatus:   http.StatusOK,
			wantCache:    forGood,
			wantVary:     "Accept-Encoding",
			wantFile:     "js/main.js",
			wantEncoding: "gzip",
		},
		{
			name:       "its own hash, plain",
			fixed:      true,
			path:       urls["js/main.js"],
			wantStatus: http.StatusOK,
			wantCache:  forGood,
			wantVary:   "Accept-Encoding",
			wantFile:   "js/main.js",
		},
		{
			name:       "its own hash, an image",
			fixed:      true,
			path:       urls["img/ship.png"],
			accept:     "gzip",
			wantStatus: http.StatusOK,
			wantCache:  forGood,
			wantFile:   "img/ship.png",
		},
		{
			name:         "an old hash",
			fixed:        true,
			path:         old("js/main.js"),
			accept:       "gzip",
			wantStatus:   http.StatusOK,
			wantCache:    "no-cache",
			wantVary:     "Accept-Encoding",
			wantFile:     "js/main.js",
			wantEncoding: "gzip",
		},
		{
			name:       "another file's hash",
			fixed:      true,
			path:       "/static/js/main.js?v=" + strings.SplitN(urls["fonts/a.woff2"], "=", 2)[1],
			wantStatus: http.StatusOK,
			wantCache:  "no-cache",
			wantVary:   "Accept-Encoding",
			wantFile:   "js/main.js",
		},
		{
			name:       "no hash",
			fixed:      true,
			path:       "/static/js/main.js",
			wantStatus: http.StatusOK,
			wantCache:  "no-cache",
			wantVary:   "Accept-Encoding",
			wantFile:   "js/main.js",
		},
		{
			name:       "an old build's prefix",
			fixed:      true,
			path:       "/static/v/0123456789abcdef/js/main.js",
			wantStatus: http.StatusOK,
			wantCache:  "no-cache",
			wantVary:   "Accept-Encoding",
			wantFile:   "js/main.js",
		},
		{
			name:       "from disk",
			path:       urls["js/main.js"],
			wantStatus: http.StatusOK,
			wantCache:  "no-cache",
			wantVary:   "Accept-Encoding",
			wantFile:   "js/main.js",
		},
		{
			name:       "missing",
			fixed:      true,
			path:       "/static/js/missing.js?v=0123456789abcdef",
			wantStatus: http.StatusNotFound,
		},
		{
			name:       "a directory",
			fixed:      true,
			path:       "/static/js?v=0123456789abcdef",
			wantStatus: http.StatusNotFound,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			fsys := linkFS()
			header := http.Header{}
			if tc.accept != "" {
				header.Set("Accept-Encoding", tc.accept)
			}
			w := serveStatic(t, newLinkRoutes(fsys, tc.fixed), http.MethodGet, tc.path, header)

			if got, want := w.Code, tc.wantStatus; got != want {
				t.Fatalf("status = %d, want %d", got, want)
			}
			if got, want := w.Header().Get("Cache-Control"), tc.wantCache; got != want {
				t.Errorf("Cache-Control = %q, want %q", got, want)
			}
			if got, want := w.Header().Get("Vary"), tc.wantVary; got != want {
				t.Errorf("Vary = %q, want %q", got, want)
			}
			if got, want := w.Header().Get("Content-Encoding"), tc.wantEncoding; got != want {
				t.Errorf("Content-Encoding = %q, want %q", got, want)
			}
			if tc.wantFile == "" {
				return
			}
			body := w.Body.Bytes()
			if tc.wantEncoding == "gzip" {
				body = gunzip(t, body)
			}
			if got, want := body, fsys[tc.wantFile].Data; !bytes.Equal(got, want) {
				t.Errorf("body = %q, want %s", got, tc.wantFile)
			}
		})
	}
}

func TestHandleStatic_HashedRevalidated(t *testing.T) {
	t.Parallel()

	handler := newLinkRoutes(linkFS(), true)
	path := fileURLs(t, linkFS())["js/main.js"]
	gzipped := http.Header{"Accept-Encoding": {"gzip"}}
	etag := serveStatic(t, handler, http.MethodGet, path, gzipped).Header().Get("ETag")

	w := serveStatic(t, handler, http.MethodGet, path, http.Header{
		"Accept-Encoding": {"gzip"},
		"If-None-Match":   {etag},
	})

	if got, want := w.Code, http.StatusNotModified; got != want {
		t.Errorf("status = %d, want %d", got, want)
	}
	if got, want := etag, `-gz"`; !strings.HasSuffix(got, want) {
		t.Errorf("ETag = %q, should end with %q", got, want)
	}
	if got, want := w.Header().Get("Cache-Control"), forGood; got != want {
		t.Errorf("Cache-Control = %q, want %q", got, want)
	}
}

// buildPage is linkFS's page with the build id's place, as index.html has it.
const buildPage = page + `<meta name="voidmarch-build" content="">`

// buildMeta matches the page's filled-in build id.
var buildMeta = regexp.MustCompile(`<meta name="voidmarch-build" content="([0-9a-f]{16})">`)

// buildFS is linkFS with the build id's place in its page.
func buildFS() fstest.MapFS {
	fsys := linkFS()
	fsys["index.html"] = &fstest.MapFile{Data: []byte(buildPage)}

	return fsys
}

func TestBuild_ThePageCarriesIt(t *testing.T) {
	t.Parallel()

	fsys := buildFS()
	files := NewStatic(fsys, true)
	mux := http.NewServeMux()
	mux.Handle("GET /{$}", HandleIndex(files))

	body := serveStatic(t, mux, http.MethodGet, "/", nil).Body.String()

	match := buildMeta.FindStringSubmatch(body)
	if match == nil {
		t.Fatalf("body = %q, should carry the build id in %s", body, buildMeta)
	}
	if got, want := match[1], Build(files); got != want {
		t.Errorf("the page's build id = %q, want the one the server sends, %q", got, want)
	}
}

func TestBuild_MovesWithAnyFile(t *testing.T) {
	t.Parallel()

	before := Build(NewStatic(buildFS(), true))
	if before == "" {
		t.Fatal("Build() = \"\", want an id")
	}
	if got := Build(NewStatic(buildFS(), true)); got != before {
		t.Errorf("Build() of the same files = %q, want %q", got, before)
	}

	tests := []struct {
		name   string
		change func(fstest.MapFS)
	}{
		{
			name:   "a script",
			change: func(f fstest.MapFS) { f["js/main.js"] = &fstest.MapFile{Data: []byte("new()")} },
		},
		{
			name:   "a font a stylesheet links",
			change: func(f fstest.MapFS) { f["fonts/a.woff2"] = &fstest.MapFile{Data: []byte("new font")} },
		},
		{
			name:   "an image nothing links",
			change: func(f fstest.MapFS) { f["img/ship.png"] = &fstest.MapFile{Data: []byte("new ship")} },
		},
		{
			name:   "a new file",
			change: func(f fstest.MapFS) { f["audio/new.ogg"] = &fstest.MapFile{Data: []byte("sound")} },
		},
		{
			name: "the page",
			change: func(f fstest.MapFS) {
				f["index.html"] = &fstest.MapFile{Data: []byte(buildPage + "<p>new</p>")}
			},
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			fsys := buildFS()
			tc.change(fsys)

			if got := Build(NewStatic(fsys, true)); got == before {
				t.Errorf("Build() = %q, want it to differ from %q", got, before)
			}
		})
	}
}

func TestBuild_NoneWhenTheFilesCanChange(t *testing.T) {
	t.Parallel()

	if got := Build(NewStatic(buildFS(), false)); got != "" {
		t.Errorf("Build() of files on disk = %q, want none", got)
	}
}

func TestBuild_NoneWithoutALinkedPage(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name string
		fsys fs.FS
	}{
		{name: "no page", fsys: gzipFS()},
		{name: "files that can't be listed", fsys: walkFailFS{buildFS()}},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			if got := Build(NewStatic(tc.fsys, true)); got != "" {
				t.Errorf("Build() = %q, want none", got)
			}
		})
	}
}
