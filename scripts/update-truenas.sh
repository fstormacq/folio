#!/usr/bin/env bash
# One-command update of the TrueNAS Custom App: fetch, build, back up, switch, check.
# If the new version does not start, the previous version and its database are put back.
set -Eeuo pipefail

# The overrides only serve tests and unusual installations.
APP_ROOT="${FOLIO_ROOT:-/mnt/SSD-storage/Apps/Folio}"
REPO_URL="${FOLIO_REPO_URL:-https://github.com/fstormacq/folio.git}"
PROJECT="${FOLIO_PROJECT:-ix-folio}"
SERVICE="app"
CONTAINER="${PROJECT}-${SERVICE}-1"
BRANCH="main"
HEALTH_TIMEOUT="${FOLIO_HEALTH_TIMEOUT:-120}"
KEPT_BACKUPS=10

SOURCE_PARENT="$APP_ROOT/source"
SOURCE_DIR="$SOURCE_PARENT/folio-main"
BACKUP_DIR="$APP_ROOT/backups"
DEPLOYED_FILE="$APP_ROOT/.folio-deployed"
FAILED_FILE="$APP_ROOT/.folio-failed"
LOCK_FILE="$APP_ROOT/.folio-update.lock"
PREVIOUS_TAG="${PROJECT}-previous:latest"

FORCE=false
PULLED=false
# What the exit handler has to undo: idle → stopped → started → finished.
STAGE=idle
BACKUP_FILE=""
OLD_IMAGE=""
OLDER_IMAGE=""
NEW_IMAGE=""
IMAGE_NAME=""
COMMIT=""
COMPOSE=()
RUN_TOOL=()

say() { echo "→ $*"; }
fail() {
	echo "Erreur : $*" >&2
	exit 1
}

as_git_user() {
	if [[ "$GIT_USER" == "root" ]]; then "$@"; else sudo -H -u "$GIT_USER" "$@"; fi
}

fetch_source() {
	[[ -d "$SOURCE_PARENT" ]] || fail "Dossier source introuvable : $SOURCE_PARENT"
	if [[ -d "$SOURCE_DIR/.git" ]]; then
		# The owner of the clone rather than the caller: also works from a root cron job.
		GIT_USER="$(stat -c %U "$SOURCE_DIR/.git")"
		[[ "$GIT_USER" != "UNKNOWN" ]] || fail "Le propriétaire de $SOURCE_DIR n'existe plus sur ce système."
		local current dirty
		current="$(as_git_user git -C "$SOURCE_DIR" branch --show-current)"
		[[ "$current" == "$BRANCH" ]] || fail "La branche locale est '$current', pas '$BRANCH'."
		dirty="$(as_git_user git -C "$SOURCE_DIR" status --porcelain)"
		[[ -z "$dirty" ]] || fail "Le dépôt contient des modifications locales. Sauvegarde-les ou nettoie-le avant la mise à jour."
		say "Récupération de origin/$BRANCH"
		as_git_user git -C "$SOURCE_DIR" pull --quiet --ff-only origin "$BRANCH"
		return
	fi
	GIT_USER="${SUDO_USER:-root}"
	say "Premier clonage du dépôt"
	local work
	work="$(mktemp -d "$SOURCE_PARENT/.folio-update.XXXXXX")"
	chown "$GIT_USER" "$work"
	as_git_user git clone --quiet --branch "$BRANCH" "$REPO_URL" "$work/folio-main"
	if [[ -e "$SOURCE_DIR" ]]; then
		local old
		old="$SOURCE_PARENT/folio-main.backup.$(date +%Y%m%d-%H%M%S)"
		mv "$SOURCE_DIR" "$old"
		say "Ancienne copie conservée dans $old"
	fi
	mv "$work/folio-main" "$SOURCE_DIR"
	rmdir "$work"
}

inspect() { docker inspect "$CONTAINER" --format "$1"; }

read_installation() {
	docker inspect "$CONTAINER" >/dev/null 2>&1 || fail "Conteneur $CONTAINER introuvable : l'application est-elle installée ?"
	local files file
	files="$(inspect '{{ index .Config.Labels "com.docker.compose.project.config_files" }}')"
	[[ -n "$files" ]] || fail "Impossible de retrouver le fichier Compose de $CONTAINER."
	COMPOSE=(docker compose -p "$PROJECT")
	while IFS= read -r -d ',' file; do
		[[ -f "$file" ]] || fail "Fichier Compose introuvable : $file"
		COMPOSE+=(-f "$file")
	done <<<"$files,"
	OLD_IMAGE="$(inspect '{{ .Image }}')"
	IMAGE_NAME="$(inspect '{{ .Config.Image }}')"

	# Same volume, path and user as the app, whatever the Compose file says.
	local database mount user
	database="$(inspect '{{ range .Config.Env }}{{ println . }}{{ end }}' | sed -n 's/^DATABASE_PATH=//p' | tail -n 1)"
	database="${database:-/data/app.sqlite}"
	mount="$(inspect "{{ range .Mounts }}{{ if eq .Destination \"$(dirname "$database")\" }}{{ if .Name }}{{ .Name }}{{ else }}{{ .Source }}{{ end }}{{ end }}{{ end }}")"
	[[ -n "$mount" ]] || fail "Aucun volume monté sur $(dirname "$database") : la base serait perdue à chaque mise à jour."
	RUN_TOOL=(docker run --rm -i --network none -v "$mount:$(dirname "$database")" -e "DATABASE_PATH=$database")
	user="$(inspect '{{ .Config.User }}')"
	[[ -z "$user" ]] || RUN_TOOL+=(--user "$user")
}

snapshot_tool() { "${RUN_TOOL[@]}" "$NEW_IMAGE" node scripts/db-snapshot.mjs "$1"; }

back_up() {
	mkdir -p "$BACKUP_DIR"
	chmod 700 "$BACKUP_DIR"
	local target
	target="$BACKUP_DIR/folio-$(date +%Y%m%d-%H%M%S)-${COMMIT:0:7}.sqlite"
	if ! (umask 077 && snapshot_tool save >"$target.partial") || ! snapshot_tool check <"$target.partial"; then
		rm -f "$target.partial"
		echo "La sauvegarde a échoué." >&2
		return 1
	fi
	mv "$target.partial" "$target"
	BACKUP_FILE="$target"
	say "Base sauvegardée dans $BACKUP_FILE"
}

# The login page goes through the server, the database and the built interface.
healthy() {
	docker exec "$CONTAINER" node -e "
		const get = (path) => fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + path, { redirect: 'manual', signal: AbortSignal.timeout(3000) });
		Promise.all([get('/healthz'), get('/login')]).then(([health, page]) => process.exit(health.ok && page.status < 400 ? 0 : 1), () => process.exit(1));
	" >/dev/null 2>&1
}

wait_healthy() {
	local deadline=$((SECONDS + HEALTH_TIMEOUT)) state
	while ((SECONDS < deadline)); do
		if healthy; then return 0; fi
		state="$(inspect '{{ .State.Status }} {{ .RestartCount }}' 2>/dev/null || echo 'absent 0')"
		case "$state" in
			exited* | dead* | absent*) return 1 ;;
		esac
		# Crash loop: no need to wait for the whole delay.
		if ((${state##* } >= 3)); then return 1; fi
		sleep 2
	done
	return 1
}

roll_back() {
	local stage="$STAGE"
	STAGE=finished
	echo >&2
	echo "La mise à jour a échoué. Retour à la version précédente…" >&2
	if [[ "$stage" == started ]]; then
		echo "Derniers journaux de la nouvelle version :" >&2
		docker logs --tail=40 "$CONTAINER" >&2
		# Do not stop the service again for the same commit at the next scheduled run.
		echo "$COMMIT" >"$FAILED_FILE"
		docker stop "$CONTAINER" >/dev/null 2>&1
		# The new version may have migrated the database, which the previous one could not read.
		if ! snapshot_tool restore <"$BACKUP_FILE"; then
			echo "ATTENTION : la base n'a pas pu être restaurée. Folio reste arrêté pour ne rien abîmer." >&2
			echo "Sauvegarde intacte : $BACKUP_FILE" >&2
			return
		fi
		echo "Base restaurée." >&2
	fi
	docker tag "$OLD_IMAGE" "$IMAGE_NAME"
	if "${COMPOSE[@]}" up -d --no-build --force-recreate "$SERVICE" >&2 && wait_healthy; then
		echo "La version précédente fonctionne à nouveau, avec ses données." >&2
	else
		echo "ATTENTION : la version précédente ne répond pas. Consulte : docker logs $CONTAINER" >&2
	fi
	[[ -z "$BACKUP_FILE" ]] || echo "Sauvegarde conservée : $BACKUP_FILE" >&2
}

on_exit() {
	local code=$?
	# The rollback must go to the end, even with a closed terminal or a failing command.
	trap '' INT TERM HUP
	set +e
	if [[ "$STAGE" == stopped || "$STAGE" == started ]]; then
		((code != 0)) || code=1
		roll_back
	fi
	exit "$code"
}

clean_up() {
	# Only our own files, by exact name pattern.
	find "$BACKUP_DIR" -maxdepth 1 -type f -name 'folio-????????-??????-???????.sqlite' | sort -r | tail -n +$((KEPT_BACKUPS + 1)) | while IFS= read -r file; do rm -f "$file"; done
	if [[ -n "$OLDER_IMAGE" && "$OLDER_IMAGE" != "$OLD_IMAGE" && "$OLDER_IMAGE" != "$NEW_IMAGE" ]]; then
		docker image rm "$OLDER_IMAGE" >/dev/null 2>&1 || true
	fi
}

main() {
	local arg
	for arg in "$@"; do
		case "$arg" in
			--force) FORCE=true ;;
			--pulled) PULLED=true ;;
			*) fail "Option inconnue : $arg. Usage : $0 [--force]" ;;
		esac
	done
	[[ "$(id -u)" -eq 0 ]] || fail "Lance ce script avec sudo."
	for arg in git docker flock; do
		command -v "$arg" >/dev/null || fail "$arg n'est pas installé ou introuvable."
	done

	if [[ "$PULLED" == false ]]; then
		exec 9>"$LOCK_FILE"
		flock -n 9 || fail "Une mise à jour est déjà en cours."
		fetch_source
		# Continue with the version of this script that was just fetched (the lock is inherited).
		exec bash "$SOURCE_DIR/scripts/update-truenas.sh" --pulled "$@"
	fi

	COMMIT="$(git -c safe.directory="$SOURCE_DIR" -C "$SOURCE_DIR" rev-parse HEAD)"
	if [[ "$FORCE" == false ]]; then
		if [[ "$(cat "$DEPLOYED_FILE" 2>/dev/null)" == "$COMMIT" ]]; then
			say "Folio est déjà à jour (${COMMIT:0:7})."
			return
		fi
		if [[ "$(cat "$FAILED_FILE" 2>/dev/null)" == "$COMMIT" ]]; then
			fail "La version ${COMMIT:0:7} a déjà échoué. Attends un correctif, ou relance avec --force."
		fi
	fi
	read_installation

	trap on_exit EXIT
	trap 'exit 130' INT TERM HUP

	# Compose moves the image name to the new build: keep the running image reachable.
	OLDER_IMAGE="$(docker image inspect "$PREVIOUS_TAG" --format '{{ .Id }}' 2>/dev/null || true)"
	docker tag "$OLD_IMAGE" "$PREVIOUS_TAG"
	say "Construction et tests de la version ${COMMIT:0:7} (Folio reste disponible)"
	"${COMPOSE[@]}" build "$SERVICE" || fail "La construction ou les tests ont échoué. Folio n'a pas été touché."
	NEW_IMAGE="$(docker image inspect "$IMAGE_NAME" --format '{{ .Id }}')"

	say "Arrêt, sauvegarde et bascule"
	STAGE=stopped
	docker stop "$CONTAINER" >/dev/null
	# Stopped first: nothing can be written between the backup and the switch.
	back_up
	STAGE=started
	"${COMPOSE[@]}" up -d --no-build --force-recreate "$SERVICE"
	say "Vérification du démarrage"
	wait_healthy
	STAGE=finished

	echo "$COMMIT" >"$DEPLOYED_FILE"
	rm -f "$FAILED_FILE"
	clean_up || echo "Le ménage des anciennes sauvegardes ou images a échoué, sans conséquence." >&2
	say "Folio est à jour (${COMMIT:0:7})."
}

main "$@"
