package server

import "io/fs"

var (
	RecoverPanic   = recoverPanic
	RequestLogger  = requestLogger
	LogRequests    = logRequests
	NewStatic      = newStaticFiles
	HandleIndex    = handleIndex
	HandleStatic   = handleStatic
	HandleOldBuild = handleOldBuild
	ErrIsDir       = errIsDir
	AcceptsGzip    = acceptsGzip
)

// NoDirFS exposes noDirFS for tests.
type NoDirFS = noDirFS

// FileURLs returns each file's hashed URL in fsys, by name.
func FileURLs(fsys fs.FS) (map[string]string, error) {
	l, err := linkFiles(fsys)
	if err != nil {
		return nil, err
	}
	urls := make(map[string]string, len(l.hashes))
	for name := range l.hashes {
		urls[name], _ = l.url(name)
	}

	return urls, nil
}

// Build returns the build id files gives each joining client.
func Build(files *staticFiles) string {
	return files.build()
}
