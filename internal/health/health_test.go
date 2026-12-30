package health_test

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/starquake/voidmarch/internal/config"
	. "github.com/starquake/voidmarch/internal/health"
)

// failingWriter is a ResponseWriter whose body writes always fail.
type failingWriter struct {
	header http.Header
}

func (f *failingWriter) Header() http.Header     { return f.header }
func (*failingWriter) WriteHeader(int)           {}
func (*failingWriter) Write([]byte) (int, error) { return 0, http.ErrHandlerTimeout }

func TestHandleHealthz(t *testing.T) {
	t.Parallel()

	w := httptest.NewRecorder()
	req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/healthz", nil)
	HandleHealthz(slog.New(slog.DiscardHandler)).ServeHTTP(w, req)

	if got, want := w.Code, http.StatusOK; got != want {
		t.Errorf("status = %d, want %d", got, want)
	}
	if got, want := w.Body.String(), `"status":"ok"`; !strings.Contains(got, want) {
		t.Errorf("body = %q, should contain %q", got, want)
	}
}

func TestHandleVersion(t *testing.T) {
	t.Parallel()

	w := httptest.NewRecorder()
	req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/version", nil)
	HandleVersion(slog.New(slog.DiscardHandler), "development", config.Deploy{}).ServeHTTP(w, req)

	var body map[string]any
	if err := json.NewDecoder(w.Body).Decode(&body); err != nil {
		t.Fatalf("decoding body: %v", err)
	}

	if got, want := body["env"], "development"; got != want {
		t.Errorf("env = %v, want %q", got, want)
	}
	if got, ok := body["version"].(string); !ok || got == "" {
		t.Error("version is empty")
	}
	if got, ok := body["commit"].(string); !ok || got == "" {
		t.Error("commit is empty")
	}
	for _, key := range []string{"deployEnv", "prNumber", "releaseTag"} {
		if got, ok := body[key]; ok {
			t.Errorf("%s = %v, want it left out on a server that wasn't deployed", key, got)
		}
	}
}

func TestHandleVersion_Deploy(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name   string
		deploy config.Deploy
		want   string
	}{
		{
			name:   "staging",
			deploy: config.Deploy{Env: config.DeployEnvStaging, ReleaseTag: "v1.2.0-rc.1"},
			want:   `"deployEnv":"staging","releaseTag":"v1.2.0-rc.1"`,
		},
		{
			name:   "preview",
			deploy: config.Deploy{Env: config.DeployEnvPreview, PRNumber: 578},
			want:   `"deployEnv":"preview","prNumber":578`,
		},
		{
			name:   "test",
			deploy: config.Deploy{Env: config.DeployEnvTest},
			want:   `"deployEnv":"test"}`,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			w := httptest.NewRecorder()
			req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/version", nil)
			HandleVersion(slog.New(slog.DiscardHandler), "production", tc.deploy).ServeHTTP(w, req)

			if got, want := w.Body.String(), tc.want; !strings.Contains(got, want) {
				t.Errorf("body = %q, should contain %q", got, want)
			}
		})
	}
}

func TestHandlers_EncodeError(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name    string
		handler func(*slog.Logger) http.Handler
		want    string
	}{
		{name: "healthz", handler: HandleHealthz, want: "error encoding health response"},
		{
			name:    "version",
			handler: func(l *slog.Logger) http.Handler { return HandleVersion(l, "production", config.Deploy{}) },
			want:    "error encoding version response",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			var logs bytes.Buffer
			logger := slog.New(slog.NewTextHandler(&logs, nil))
			req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil)
			tc.handler(logger).ServeHTTP(&failingWriter{header: http.Header{}}, req)

			if got, want := logs.String(), tc.want; !strings.Contains(got, want) {
				t.Errorf("logs = %q, should contain %q", got, want)
			}
		})
	}
}
