package integration_test

import (
	"os"
	"path/filepath"
	"regexp"
	"testing"
)

// buildMeta matches the page's build id (#462).
var buildMeta = regexp.MustCompile(`<meta name="voidmarch-build" content="([0-9a-f]{16})">`)

func TestWebClient_WelcomeNamesThePagesBuild(t *testing.T) {
	t.Parallel()

	baseURL := startServer(t, nil)

	page := get(t, baseURL+"/").body
	match := buildMeta.FindStringSubmatch(page)
	if match == nil {
		t.Fatalf("index.html should carry its build id in %s", buildMeta)
	}
	_, welcome := connect(t, baseURL, "Sanne")
	if got, want := welcome.GetBuild(), match[1]; got != want {
		t.Errorf("Welcome build = %q, want the page's, %q", got, want)
	}
}

func TestWebClient_NoBuildFromAWebDir(t *testing.T) {
	t.Parallel()

	dir := t.TempDir()
	page := `<meta name="voidmarch-build" content="">`
	if err := os.WriteFile(filepath.Join(dir, "index.html"), []byte(page), 0o600); err != nil {
		t.Fatalf("writing index.html: %v", err)
	}
	baseURL := startServer(t, map[string]string{"WEB_DIR": dir})

	_, welcome := connect(t, baseURL, "Sanne")
	if got := welcome.GetBuild(); got != "" {
		t.Errorf("Welcome build = %q, want none: the files can change while the server runs", got)
	}
}
