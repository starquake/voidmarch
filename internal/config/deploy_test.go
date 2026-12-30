package config_test

import (
	"errors"
	"testing"

	. "github.com/starquake/voidmarch/internal/config"
)

func TestParse_Deploy(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name string
		env  map[string]string
		want Deploy
	}{
		{name: "not deployed", env: nil, want: Deploy{}},
		{
			name: "production with its tag",
			env:  map[string]string{"DEPLOY_ENV": "production", "RELEASE_TAG": "v1.2.0"},
			want: Deploy{Env: DeployEnvProduction, ReleaseTag: "v1.2.0"},
		},
		{
			name: "staging with a release candidate",
			env:  map[string]string{"DEPLOY_ENV": "staging", "RELEASE_TAG": "v1.2.0-rc.1"},
			want: Deploy{Env: DeployEnvStaging, ReleaseTag: "v1.2.0-rc.1"},
		},
		{
			name: "production without a tag",
			env:  map[string]string{"DEPLOY_ENV": "production"},
			want: Deploy{Env: DeployEnvProduction},
		},
		{
			name: "test",
			env:  map[string]string{"DEPLOY_ENV": "test"},
			want: Deploy{Env: DeployEnvTest},
		},
		{
			name: "development",
			env:  map[string]string{"DEPLOY_ENV": "development"},
			want: Deploy{Env: DeployEnvDevelopment},
		},
		{
			name: "a preview",
			env:  map[string]string{"DEPLOY_ENV": "preview", "PR_NUMBER": "578"},
			want: Deploy{Env: DeployEnvPreview, PRNumber: 578},
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			cfg, err := Parse(envFunc(tc.env))
			if err != nil {
				t.Fatalf("Parse() error = %v", err)
			}
			if got, want := cfg.Deploy, tc.want; got != want {
				t.Errorf("cfg.Deploy = %+v, want %+v", got, want)
			}
		})
	}
}

func TestParse_DeployErrors(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name string
		env  map[string]string
		want error
	}{
		{
			name: "unknown deploy env",
			env:  map[string]string{"DEPLOY_ENV": "moon"},
			want: ErrInvalidDeployEnv,
		},
		{
			name: "pr number not a number",
			env:  map[string]string{"DEPLOY_ENV": "preview", "PR_NUMBER": "pr-578"},
			want: ErrInvalidPRNumber,
		},
		{
			name: "pr number zero",
			env:  map[string]string{"DEPLOY_ENV": "preview", "PR_NUMBER": "0"},
			want: ErrInvalidPRNumber,
		},
		{
			name: "pr number with a leading zero",
			env:  map[string]string{"DEPLOY_ENV": "preview", "PR_NUMBER": "0578"},
			want: ErrInvalidPRNumber,
		},
		{
			name: "release tag without a v",
			env:  map[string]string{"DEPLOY_ENV": "production", "RELEASE_TAG": "1.2.0"},
			want: ErrInvalidReleaseTag,
		},
		{
			name: "release tag not a version",
			env:  map[string]string{"DEPLOY_ENV": "staging", "RELEASE_TAG": "v1.2.0-beta"},
			want: ErrInvalidReleaseTag,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			_, err := Parse(envFunc(tc.env))
			if got, want := err, tc.want; !errors.Is(got, want) {
				t.Errorf("Parse() error = %v, want %v", got, want)
			}
		})
	}
}
