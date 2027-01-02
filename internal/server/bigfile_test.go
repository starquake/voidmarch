package server_test

import (
	"io/fs"
	"testing"

	. "github.com/starquake/voidmarch/internal/server"
	"github.com/starquake/voidmarch/internal/web"
)

// takenAtOnce is how much of a file Linux takes at once from the server for
// a reader on the same machine, as Caddy is, that stalls. 2.6 MB was
// measured on a Linux 7.0 kernel with its default buffers (#584); this
// leaves room below that.
const takenAtOnce = 2 << 20

func TestStatic_EveryFileIsTakenAtOnceSoASlowLinkCantCutItOff(t *testing.T) {
	t.Parallel()

	static, err := web.Static()
	if err != nil {
		t.Fatalf("Static() error = %v", err)
	}
	err = fs.WalkDir(static, ".", func(name string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		info, err := d.Info()
		if err != nil {
			return err //nolint:wrapcheck // a test's walk.
		}
		if info.Size() > takenAtOnce {
			t.Errorf(
				"%s is %d bytes, over the %d Linux takes at once: behind Caddy on a slow link it may "+
					"not be sent within WriteTimeout (%v). Give a file a deadline that grows with its size (#584).",
				name,
				info.Size(),
				takenAtOnce,
				WriteTimeout,
			)
		}

		return nil
	})
	if err != nil {
		t.Fatalf("WalkDir() error = %v", err)
	}
}
