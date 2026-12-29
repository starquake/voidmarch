package server_test

import (
	"io/fs"
	"net/http"
	"regexp"
	"testing"
	"testing/fstest"

	. "github.com/starquake/voidmarch/internal/server"
)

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
