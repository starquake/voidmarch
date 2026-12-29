package integration_test

import (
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

	baseURL := startServer(t, map[string]string{"WEB_DIR": t.TempDir()})

	_, welcome := connect(t, baseURL, "Sanne")
	if got := welcome.GetBuild(); got != "" {
		t.Errorf("Welcome build = %q, want none: the files can change while the server runs", got)
	}
}
