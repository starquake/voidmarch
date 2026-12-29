package players

import (
	"errors"
	"fmt"
	"log/slog"
	"net/http"

	"github.com/starquake/voidmarch/internal/handlers"
)

// MaxKnownTokens is how many tokens one HandleKnown request may ask about:
// as many as the browser keeps set aside, MAX_OLD_TOKENS in
// frontend/src/settings.ts, which must match.
const MaxKnownTokens = 5

var (
	// errRegisterFailed is what a player sees when the database fails them.
	errRegisterFailed = errors.New("the server couldn't save your name, try again")
	// errTooManyRegistrations is what a player sees over the limit (#19).
	errTooManyRegistrations = errors.New(
		"too many new names from your address, try again in a minute",
	)
	// errKnownFailed is what a player sees when the database fails a
	// HandleKnown request.
	errKnownFailed = errors.New("the server couldn't look up your keys, try again")
	// errTooManyQuestions is what a player sees over HandleKnown's limit.
	errTooManyQuestions = errors.New(
		"too many questions from your address, try again in a minute",
	)
	// errTooManyTokens is the answer to a request with more than
	// MaxKnownTokens tokens.
	errTooManyTokens = fmt.Errorf("ask about at most %d keys at once", MaxKnownTokens)
)

// HandleRegister registers a player by name and returns their id and token,
// which the browser keeps for the WebSocket's Hello. limiter caps how often
// one address may register.
func HandleRegister(logger *slog.Logger, store *Store, limiter *Limiter) http.Handler {
	type request struct {
		Name string `json:"name"`
	}
	type response struct {
		ID    string `json:"id"`
		Name  string `json:"name"`
		Token string `json:"token"`
	}

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ctx := r.Context()

		if !limiter.Allow(r) {
			logger.InfoContext(ctx, "registration limited", slog.String("addr", r.RemoteAddr))
			writeError(w, r, logger, http.StatusTooManyRequests, errTooManyRegistrations)

			return
		}

		req, err := handlers.DecodeJSON[request](w, r)
		if errors.Is(err, handlers.ErrNotJSON) {
			writeError(w, r, logger, http.StatusUnsupportedMediaType, err)

			return
		}
		if err != nil {
			writeError(w, r, logger, http.StatusBadRequest, err)

			return
		}

		player, token, err := store.Register(ctx, req.Name)
		if errors.Is(err, ErrInvalidName) {
			writeError(w, r, logger, http.StatusBadRequest, ErrInvalidName)

			return
		}
		if err != nil {
			logger.ErrorContext(ctx, "error registering player", slog.Any("err", err))
			writeError(w, r, logger, http.StatusInternalServerError, errRegisterFailed)

			return
		}

		logger.InfoContext(ctx, "player registered",
			slog.String("playerId", player.ID),
			slog.String("name", player.Name),
		)
		res := response{ID: player.ID, Name: player.Name, Token: token}
		if err = handlers.EncodeJSON(w, http.StatusCreated, res); err != nil {
			logger.ErrorContext(ctx, "error encoding register response", slog.Any("err", err))
		}
	})
}

// HandleKnown answers which of the given tokens belong to a player, so a
// browser can use a token again that an earlier server didn't know (#581).
// The tokens come in the body, never in the address. limiter caps how often
// one address may ask.
func HandleKnown(logger *slog.Logger, store *Store, limiter *Limiter) http.Handler {
	type request struct {
		Tokens []string `json:"tokens"`
	}
	type response struct {
		Known []string `json:"known"`
	}

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ctx := r.Context()

		if !limiter.Allow(r) {
			logger.InfoContext(ctx, "token question limited", slog.String("addr", r.RemoteAddr))
			writeError(w, r, logger, http.StatusTooManyRequests, errTooManyQuestions)

			return
		}

		req, err := handlers.DecodeJSON[request](w, r)
		if errors.Is(err, handlers.ErrNotJSON) {
			writeError(w, r, logger, http.StatusUnsupportedMediaType, err)

			return
		}
		if err != nil {
			writeError(w, r, logger, http.StatusBadRequest, err)

			return
		}
		if len(req.Tokens) > MaxKnownTokens {
			writeError(w, r, logger, http.StatusBadRequest, errTooManyTokens)

			return
		}

		known, err := store.Known(ctx, req.Tokens)
		if err != nil {
			logger.ErrorContext(ctx, "error looking up tokens", slog.Any("err", err))
			writeError(w, r, logger, http.StatusInternalServerError, errKnownFailed)

			return
		}

		logger.InfoContext(ctx, "tokens looked up",
			slog.Int("asked", len(req.Tokens)),
			slog.Int("known", len(known)),
		)
		if err = handlers.EncodeJSON(w, http.StatusOK, response{Known: known}); err != nil {
			logger.ErrorContext(ctx, "error encoding known response", slog.Any("err", err))
		}
	})
}

// writeError answers with a JSON error; its message is safe to show players.
func writeError(
	w http.ResponseWriter,
	r *http.Request,
	logger *slog.Logger,
	status int,
	err error,
) {
	type errorResponse struct {
		Error string `json:"error"`
	}

	if encErr := handlers.EncodeJSON(w, status, errorResponse{Error: err.Error()}); encErr != nil {
		logger.ErrorContext(r.Context(), "error encoding error response", slog.Any("err", encErr))
	}
}
