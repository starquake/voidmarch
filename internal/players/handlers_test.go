package players_test

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	. "github.com/starquake/voidmarch/internal/players"
	"github.com/starquake/voidmarch/internal/testutil"
)

func register(t *testing.T, store *Store, contentType, body string) *httptest.ResponseRecorder {
	t.Helper()

	w := httptest.NewRecorder()
	req := httptest.NewRequestWithContext(
		t.Context(),
		http.MethodPost,
		"/api/players",
		strings.NewReader(body),
	)
	req.Header.Set("Content-Type", contentType)
	HandleRegister(slog.New(slog.DiscardHandler), store, NewLimiter(0)).ServeHTTP(w, req)

	return w
}

func TestHandleRegister(t *testing.T) {
	t.Parallel()

	store := NewStore(testutil.OpenDB(t))
	w := register(t, store, "application/json", `{"name":"Sanne"}`)

	if got, want := w.Code, http.StatusCreated; got != want {
		t.Fatalf("status = %d, want %d", got, want)
	}
	var res struct {
		ID    string `json:"id"`
		Name  string `json:"name"`
		Token string `json:"token"`
	}
	if err := json.NewDecoder(w.Body).Decode(&res); err != nil {
		t.Fatalf("decoding response: %v", err)
	}
	if got, want := res.Name, "Sanne"; got != want {
		t.Errorf("name = %q, want %q", got, want)
	}

	player, ok, err := store.ByToken(t.Context(), res.Token)
	if err != nil {
		t.Fatalf("ByToken() error = %v", err)
	}
	if !ok {
		t.Fatal("the returned token is not in the store")
	}
	if got, want := player.ID, res.ID; got != want {
		t.Errorf("stored id = %q, want %q", got, want)
	}
}

func TestHandleRegister_Errors(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name        string
		contentType string
		body        string
		wantStatus  int
		wantError   string
	}{
		{
			name:        "bad name",
			contentType: "application/json",
			body:        `{"name":"Mo!"}`,
			wantStatus:  http.StatusBadRequest,
			wantError:   "a name is",
		},
		{
			name:        "empty",
			contentType: "application/json",
			body:        `{"name":""}`,
			wantStatus:  http.StatusBadRequest,
			wantError:   "a name is",
		},
		{
			name:        "broken json",
			contentType: "application/json",
			body:        `{`,
			wantStatus:  http.StatusBadRequest,
			wantError:   "json",
		},
		{
			name:        "form post",
			contentType: "text/plain",
			body:        `name=Mo`,
			wantStatus:  http.StatusUnsupportedMediaType,
			wantError:   "application/json",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			w := register(t, NewStore(testutil.OpenDB(t)), tc.contentType, tc.body)

			if got, want := w.Code, tc.wantStatus; got != want {
				t.Errorf("status = %d, want %d", got, want)
			}
			if got, want := w.Body.String(), tc.wantError; !strings.Contains(got, want) {
				t.Errorf("body = %q, should contain %q", got, want)
			}
		})
	}
}

func TestHandleRegister_DatabaseFailure(t *testing.T) {
	t.Parallel()

	db := testutil.OpenDB(t)
	_ = db.Close()
	w := register(t, NewStore(db), "application/json", `{"name":"Sanne"}`)

	if got, want := w.Code, http.StatusInternalServerError; got != want {
		t.Errorf("status = %d, want %d", got, want)
	}
	if got, want := w.Body.String(), "couldn't save your name"; !strings.Contains(got, want) {
		t.Errorf("body = %q, should contain %q", got, want)
	}
}

func TestHandleRegister_Limited(t *testing.T) {
	t.Parallel()

	handler := HandleRegister(
		slog.New(slog.DiscardHandler),
		NewStore(testutil.OpenDB(t)),
		NewLimiter(1),
	)
	codes := make([]int, 0, 2)
	for range 2 {
		w := httptest.NewRecorder()
		req := httptest.NewRequestWithContext(
			t.Context(),
			http.MethodPost,
			"/api/players",
			strings.NewReader(`{"name":"Sanne"}`),
		)
		req.Header.Set("Content-Type", "application/json")
		handler.ServeHTTP(w, req)
		codes = append(codes, w.Code)
		if w.Code == http.StatusTooManyRequests {
			if got, want := w.Body.String(), "try again in a minute"; !strings.Contains(got, want) {
				t.Errorf("body = %q, should contain %q", got, want)
			}
		}
	}

	want := []int{http.StatusCreated, http.StatusTooManyRequests}
	if !slices.Equal(codes, want) {
		t.Errorf("status codes = %v, want %v", codes, want)
	}
}

func askKnown(t *testing.T, store *Store, contentType, body string) *httptest.ResponseRecorder {
	t.Helper()

	w := httptest.NewRecorder()
	req := httptest.NewRequestWithContext(
		t.Context(),
		http.MethodPost,
		"/api/players/known",
		strings.NewReader(body),
	)
	req.Header.Set("Content-Type", contentType)
	HandleKnown(slog.New(slog.DiscardHandler), store, NewLimiter(0)).ServeHTTP(w, req)

	return w
}

func TestHandleKnown(t *testing.T) {
	t.Parallel()

	store := NewStore(testutil.OpenDB(t))
	_, token, err := store.Register(t.Context(), "Sanne")
	if err != nil {
		t.Fatalf("Register() error = %v", err)
	}

	tests := []struct {
		name string
		body string
		want []string
	}{
		{name: "none asked", body: `{"tokens":[]}`, want: []string{}},
		{name: "no tokens field", body: `{}`, want: []string{}},
		{name: "unknown", body: `{"tokens":["nope"]}`, want: []string{}},
		{
			name: "known among unknown",
			body: `{"tokens":["nope","` + token + `","other"]}`,
			want: []string{token},
		},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			w := askKnown(t, store, "application/json", tc.body)

			if got, want := w.Code, http.StatusOK; got != want {
				t.Fatalf("status = %d, want %d", got, want)
			}
			var res struct {
				Known []string `json:"known"`
			}
			if decErr := json.NewDecoder(w.Body).Decode(&res); decErr != nil {
				t.Fatalf("decoding response: %v", decErr)
			}
			if res.Known == nil {
				t.Error("known = null, want a list")
			}
			if !slices.Equal(res.Known, tc.want) {
				t.Errorf("known = %v, want %v", res.Known, tc.want)
			}
		})
	}
}

func TestHandleKnown_Errors(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name        string
		contentType string
		body        string
		wantStatus  int
		wantError   string
	}{
		{
			name:        "too many tokens",
			contentType: "application/json",
			body:        `{"tokens":["a","b","c","d","e","f"]}`,
			wantStatus:  http.StatusBadRequest,
			wantError:   "at most 5 keys",
		},
		{
			name:        "broken json",
			contentType: "application/json",
			body:        `{`,
			wantStatus:  http.StatusBadRequest,
			wantError:   "json",
		},
		{
			name:        "not a list",
			contentType: "application/json",
			body:        `{"tokens":"a"}`,
			wantStatus:  http.StatusBadRequest,
			wantError:   "json",
		},
		{
			name:        "form post",
			contentType: "text/plain",
			body:        `tokens=a`,
			wantStatus:  http.StatusUnsupportedMediaType,
			wantError:   "application/json",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			w := askKnown(t, NewStore(testutil.OpenDB(t)), tc.contentType, tc.body)

			if got, want := w.Code, tc.wantStatus; got != want {
				t.Errorf("status = %d, want %d", got, want)
			}
			if got, want := w.Body.String(), tc.wantError; !strings.Contains(got, want) {
				t.Errorf("body = %q, should contain %q", got, want)
			}
		})
	}
}

func TestHandleKnown_DatabaseFailure(t *testing.T) {
	t.Parallel()

	db := testutil.OpenDB(t)
	_ = db.Close()
	w := askKnown(t, NewStore(db), "application/json", `{"tokens":["nope"]}`)

	if got, want := w.Code, http.StatusInternalServerError; got != want {
		t.Errorf("status = %d, want %d", got, want)
	}
	if got, want := w.Body.String(), "couldn't look up your keys"; !strings.Contains(got, want) {
		t.Errorf("body = %q, should contain %q", got, want)
	}
}

func TestHandleKnown_Limited(t *testing.T) {
	t.Parallel()

	handler := HandleKnown(
		slog.New(slog.DiscardHandler),
		NewStore(testutil.OpenDB(t)),
		NewLimiter(1),
	)
	codes := make([]int, 0, 2)
	for range 2 {
		w := httptest.NewRecorder()
		req := httptest.NewRequestWithContext(
			t.Context(),
			http.MethodPost,
			"/api/players/known",
			strings.NewReader(`{"tokens":["nope"]}`),
		)
		req.Header.Set("Content-Type", "application/json")
		handler.ServeHTTP(w, req)
		codes = append(codes, w.Code)
		if w.Code == http.StatusTooManyRequests {
			if got, want := w.Body.String(), "try again in a minute"; !strings.Contains(got, want) {
				t.Errorf("body = %q, should contain %q", got, want)
			}
		}
	}

	want := []int{http.StatusOK, http.StatusTooManyRequests}
	if !slices.Equal(codes, want) {
		t.Errorf("status codes = %v, want %v", codes, want)
	}
}
