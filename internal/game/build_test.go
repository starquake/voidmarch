package game_test

import (
	"testing"

	. "github.com/starquake/voidmarch/internal/game"
	"github.com/starquake/voidmarch/internal/wire"
)

func TestHandleWS_WelcomeCarriesTheBuild(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name string
		opts []WSOption
		want string
	}{
		{
			name: "a build",
			opts: []WSOption{WithBuild(func() string { return "0123456789abcdef" })},
			want: "0123456789abcdef",
		},
		{name: "none", want: ""},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			s := newWSServer(t, tc.opts...)
			_, welcome := joinWS(t, s, "Sanne", wire.Binary)

			if got, want := welcome.GetBuild(), tc.want; got != want {
				t.Errorf("Build = %q, want %q", got, want)
			}
		})
	}
}
