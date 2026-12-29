package integration_test

import (
	"encoding/json"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"testing"
)

// registerPlayer registers name through the API and returns the token.
func registerPlayer(t *testing.T, baseURL, name string) string {
	t.Helper()

	req, err := http.NewRequestWithContext(t.Context(), http.MethodPost, baseURL+"/api/players",
		strings.NewReader(`{"name":"`+name+`"}`))
	if err != nil {
		t.Fatalf("http.NewRequestWithContext() error = %v", err)
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("POST /api/players error = %v", err)
	}
	defer func() { _ = resp.Body.Close() }()

	if got, want := resp.StatusCode, http.StatusCreated; got != want {
		t.Fatalf("status = %d, want %d", got, want)
	}
	var res struct {
		Token string `json:"token"`
	}
	if err = json.NewDecoder(resp.Body).Decode(&res); err != nil {
		t.Fatalf("decoding response: %v", err)
	}
	if res.Token == "" {
		t.Fatal("empty token")
	}

	return res.Token
}

func TestPlayers_Register(t *testing.T) {
	t.Parallel()

	baseURL := startServer(t, nil)
	registerPlayer(t, baseURL, "Sanne")
}

func TestPlayers_Known(t *testing.T) {
	t.Parallel()

	baseURL := startServer(t, nil)
	token := registerPlayer(t, baseURL, "Sanne")

	req, err := http.NewRequestWithContext(
		t.Context(),
		http.MethodPost,
		baseURL+"/api/players/known",
		strings.NewReader(`{"tokens":["nope","`+token+`"]}`),
	)
	if err != nil {
		t.Fatalf("http.NewRequestWithContext() error = %v", err)
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("POST /api/players/known error = %v", err)
	}
	defer func() { _ = resp.Body.Close() }()

	if got, want := resp.StatusCode, http.StatusOK; got != want {
		t.Fatalf("status = %d, want %d", got, want)
	}
	var res struct {
		Known []string `json:"known"`
	}
	if err = json.NewDecoder(resp.Body).Decode(&res); err != nil {
		t.Fatalf("decoding response: %v", err)
	}
	if got, want := res.Known, []string{token}; !slices.Equal(got, want) {
		t.Errorf("known = %v, want %v", got, want)
	}
}

func TestPlayers_RegisterRejectsForms(t *testing.T) {
	t.Parallel()

	baseURL := startServer(t, nil)
	req, err := http.NewRequestWithContext(
		t.Context(),
		http.MethodPost,
		baseURL+"/api/players",
		strings.NewReader("name=Mo"),
	)
	if err != nil {
		t.Fatalf("http.NewRequestWithContext() error = %v", err)
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("POST error = %v", err)
	}
	_ = resp.Body.Close()

	if got, want := resp.StatusCode, http.StatusUnsupportedMediaType; got != want {
		t.Errorf("status = %d, want %d", got, want)
	}
}

func TestPlayers_AFullServerOnOneNetwork(t *testing.T) {
	t.Parallel()

	// Sixteen friends on one Wi-Fi share an address; all of them get a name,
	// each after asking about an old token, which has a count of its own.
	baseURL := startServer(t, nil)
	for i := range 16 {
		if got, want := askKnownStatus(t, baseURL), http.StatusOK; got != want {
			t.Fatalf("friend %d: POST /api/players/known status = %d, want %d", i+1, got, want)
		}
		registerPlayer(t, baseURL, "Friend "+strconv.Itoa(i+1))
	}
}

// askKnownStatus asks the server about a token it doesn't know and returns
// the answer's status.
func askKnownStatus(t *testing.T, baseURL string) int {
	t.Helper()

	req, err := http.NewRequestWithContext(
		t.Context(),
		http.MethodPost,
		baseURL+"/api/players/known",
		strings.NewReader(`{"tokens":["nope"]}`),
	)
	if err != nil {
		t.Fatalf("http.NewRequestWithContext() error = %v", err)
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("POST /api/players/known error = %v", err)
	}
	_ = resp.Body.Close()

	return resp.StatusCode
}
