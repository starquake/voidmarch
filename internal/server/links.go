package server

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"path"
	"regexp"
	"strings"
)

const (
	// hashBytes is how much of a file's SHA-256 its URL carries.
	hashBytes = 8
	// staticPrefix is where the files are served.
	staticPrefix = "/static/"
	// emptyImportMap is index.html's import map, which the server fills in.
	emptyImportMap = `<script type="importmap">{"imports":{}}</script>`
	// emptyBuild is index.html's build id, which the server fills in.
	emptyBuild = `<meta name="voidmarch-build" content="">`
)

// links names every file by a URL carrying its own content hash (#470): a
// file that didn't change keeps its URL across deploys, so the browser keeps
// it for good.
type links struct {
	// hashes maps each file's name to the hash of the bytes it is served as.
	hashes map[string]string
	// bodies holds the files served rewritten to name the hashed URLs: the
	// page and the stylesheets.
	bodies map[string][]byte
	// scriptSource is the CSP source that allows the page's import map, or
	// empty when the page has none.
	scriptSource string
	// build is the id of the client (#462): the hash of the linked page,
	// which names every file by its hash. Empty when there is no page.
	build string
}

// hashOf is the hash a URL carries for a file served as data.
func hashOf(data []byte) string {
	sum := sha256.Sum256(data)

	return hex.EncodeToString(sum[:hashBytes])
}

// linkFiles hashes the files in fsys. The stylesheets are hashed as they are
// served, with their url()s rewritten, so they come after the files they link;
// the page comes last, as it links them all.
func linkFiles(fsys fs.FS) (*links, error) {
	l := &links{hashes: map[string]string{}, bodies: map[string][]byte{}}
	var sheets []string
	err := fs.WalkDir(fsys, ".", func(name string, entry fs.DirEntry, err error) error {
		if err != nil {
			return fmt.Errorf("error walking %q: %w", name, err)
		}
		switch {
		case entry.IsDir(), name == indexFile:
			return nil
		case path.Ext(name) == ".css":
			sheets = append(sheets, name)

			return nil
		default:
		}
		data, readErr := fs.ReadFile(fsys, name)
		if readErr != nil {
			return fmt.Errorf(errReadingFile, name, readErr)
		}
		l.hashes[name] = hashOf(data)

		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("error hashing the files: %w", err)
	}

	for _, name := range sheets {
		var data []byte
		if data, err = fs.ReadFile(fsys, name); err != nil {
			return nil, fmt.Errorf(errReadingFile, name, err)
		}
		body := l.linkSheet(name, data)
		l.bodies[name] = body
		l.hashes[name] = hashOf(body)
	}

	page, err := fs.ReadFile(fsys, indexFile)
	if errors.Is(err, fs.ErrNotExist) {
		return l, nil
	}
	if err != nil {
		return nil, fmt.Errorf(errReadingFile, indexFile, err)
	}
	if err = l.linkPage(page); err != nil {
		return nil, fmt.Errorf("error hashing the links in %q: %w", indexFile, err)
	}

	return l, nil
}

// url is the hashed URL of the named file, or false when there is no such file.
func (l *links) url(name string) (string, bool) {
	hash, ok := l.hashes[name]
	if !ok {
		return "", false
	}

	return staticPrefix + name + "?v=" + hash, true
}

// pageLink matches an attribute naming a static file.
var pageLink = regexp.MustCompile(`="/static/([^"?#]+)"`)

// linkPage writes the page with its links hashed and its import map filled
// in: the browser resolves the modules' relative imports through it, and the
// client looks up the other files' URLs in it. Then it writes the page's
// hash into the page, as the client's build id.
func (l *links) linkPage(page []byte) error {
	page = pageLink.ReplaceAllFunc(page, func(attr []byte) []byte {
		name := string(pageLink.FindSubmatch(attr)[1])
		if url, ok := l.url(name); ok {
			return []byte(`="` + url + `"`)
		}

		return attr
	})

	imports := make(map[string]string, len(l.hashes))
	for name := range l.hashes {
		url, _ := l.url(name)
		imports[staticPrefix+name] = url
	}
	importMap, err := json.Marshal(map[string]map[string]string{"imports": imports})
	if err != nil {
		return fmt.Errorf("error writing the import map: %w", err)
	}
	if bytes.Contains(page, []byte(emptyImportMap)) {
		filled := `<script type="importmap">` + string(importMap) + `</script>`
		page = bytes.Replace(page, []byte(emptyImportMap), []byte(filled), 1)
		sum := sha256.Sum256(importMap)
		l.scriptSource = "'sha256-" + base64.StdEncoding.EncodeToString(sum[:]) + "'"
	}
	l.build = hashOf(page)
	page = bytes.Replace(
		page,
		[]byte(emptyBuild),
		[]byte(`<meta name="voidmarch-build" content="`+l.build+`">`),
		1,
	)
	l.bodies[indexFile] = page

	return nil
}

// sheetLink matches a stylesheet's url(), quoted or not.
var sheetLink = regexp.MustCompile(`url\(\s*(["']?)([^"')]+)(["']?)\s*\)`)

// linkSheet rewrites the stylesheet's url()s of static files to their hashed
// URLs, so the page's preload of a font names the URL the stylesheet asks for.
func (l *links) linkSheet(name string, sheet []byte) []byte {
	return sheetLink.ReplaceAllFunc(sheet, func(ref []byte) []byte {
		match := sheetLink.FindSubmatch(ref)
		target := string(match[2])
		if strings.ContainsAny(target, ":?#") {
			return ref
		}
		var file string
		switch {
		case strings.HasPrefix(target, staticPrefix):
			file = strings.TrimPrefix(target, staticPrefix)
		case strings.HasPrefix(target, "/"):
			return ref
		default:
			file = path.Join(path.Dir(name), target)
		}
		if url, ok := l.url(file); ok {
			return []byte(`url("` + url + `")`)
		}

		return ref
	})
}
