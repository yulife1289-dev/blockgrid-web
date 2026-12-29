#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
container=$(docker run -d --rm -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16-bookworm)
trap 'docker stop "$container" >/dev/null' EXIT
for i in {1..45}; do
  if docker exec "$container" pg_isready -U postgres -h 127.0.0.1 > /dev/null; then break; fi
  sleep 1
done
sql() { docker exec -i "$container" psql -Xq -U postgres -v ON_ERROR_STOP=1; }
sql <<'SQL'
create role anon;
create role authenticated;
SQL
sql < supabase/migrations/001_create_leaderboard.sql
sql < supabase/migrations/002_retention.sql
sql < test/fixtures/score-privileges.sql
sql < test/fixtures/retention-cohorts.sql
report=$(docker exec -i "$container" psql -XqAt -U postgres -v ON_ERROR_STOP=1 < supabase/retention-report.sql)
# Baseline participation must not remove a browser from a later experiment.
grep -Fxq 'replay|treatment|1|1|100.0' <<< "$report"
grep -Fxq 'pool|control|1|1|100.0' <<< "$report"
# An actual return on day 1 and day 3 is a D1 return, never a D7 return.
grep -Fxq 'daily|daily|control|1|1|100.0|1|0|0.0' <<< "$report"
# Effects: cross-mode second-game move converts (treatment); same-game resume does not
# (control); the 2h-old anchor is too immature to count in either arm.
grep -Fxq 'effects|treatment|1|1|100.0' <<< "$report"
grep -Fxq 'effects|control|1|0|0.0' <<< "$report"
echo 'Database permissions, separate rankings, and measured cohort results verified.'
sql < supabase/local/003_local_ux.sql
sql < test/fixtures/score-privileges.sql
sql < test/fixtures/ux.sql
ux=$(docker exec -i "$container" psql -XqAt -U postgres -v ON_ERROR_STOP=1 < supabase/ux-report.sql)
grep -Fxq 'classic|baseline|control|1|3.00|4.00|0.0000|0.0000|9.00|3.00|1.0000|0.0000' <<< "$ux"
echo 'Local UX migration, privacy and session metrics verified.'
