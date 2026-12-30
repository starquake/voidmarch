package config

import (
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strconv"
)

// Deploy environments accepted in DEPLOY_ENV, which deploy.sh sets on each
// deployed server (#442).
const (
	DeployEnvProduction  = "production"
	DeployEnvStaging     = "staging"
	DeployEnvTest        = "test"
	DeployEnvDevelopment = "development"
	DeployEnvPreview     = "preview"
)

var (
	// ErrInvalidDeployEnv is returned when DEPLOY_ENV holds an unknown environment.
	ErrInvalidDeployEnv = errors.New("invalid DEPLOY_ENV")
	// ErrInvalidPRNumber is returned when PR_NUMBER is not a positive number.
	ErrInvalidPRNumber = errors.New("invalid PR_NUMBER")
	// ErrInvalidReleaseTag is returned when RELEASE_TAG is not vX.Y.Z or vX.Y.Z-rc.N.
	ErrInvalidReleaseTag = errors.New("invalid RELEASE_TAG")
)

var releaseTagPattern = regexp.MustCompile(`^v[0-9]+\.[0-9]+\.[0-9]+(-rc\.[0-9]+)?$`)

// Deploy says where a deployed server runs, for the version the game shows
// (#442). APP_ENV is production on every deployed server, so it can't tell.
type Deploy struct {
	// Env is DEPLOY_ENV, empty for a server that wasn't deployed.
	Env string
	// PRNumber is the pull request a preview runs, 0 for none.
	PRNumber int
	// ReleaseTag is the tag staging or production was deployed from, empty
	// when unknown.
	ReleaseTag string
}

// parseDeploy is DEPLOY_ENV, PR_NUMBER and RELEASE_TAG, each empty when unset.
func parseDeploy(getenv func(string) string) (Deploy, error) {
	var d Deploy
	if val := getenv("DEPLOY_ENV"); val != "" {
		envs := []string{
			DeployEnvProduction,
			DeployEnvStaging,
			DeployEnvTest,
			DeployEnvDevelopment,
			DeployEnvPreview,
		}
		if !slices.Contains(envs, val) {
			return Deploy{}, fmt.Errorf(invalidValue, ErrInvalidDeployEnv, val)
		}
		d.Env = val
	}

	if val := getenv("PR_NUMBER"); val != "" {
		n, err := strconv.Atoi(val)
		if err != nil || n <= 0 || strconv.Itoa(n) != val {
			return Deploy{}, fmt.Errorf(invalidValue, ErrInvalidPRNumber, val)
		}
		d.PRNumber = n
	}

	if val := getenv("RELEASE_TAG"); val != "" {
		if !releaseTagPattern.MatchString(val) {
			return Deploy{}, fmt.Errorf(invalidValue, ErrInvalidReleaseTag, val)
		}
		d.ReleaseTag = val
	}

	return d, nil
}
