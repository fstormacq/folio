#!/usr/bin/env bash
set -Eeuo pipefail

# Update the TrueNAS Custom App from GitHub and rebuild its existing Compose project.
APP_ROOT="/mnt/SSD-storage/Apps/Folio"
SOURCE_PARENT="$APP_ROOT/source"
SOURCE_DIR="$SOURCE_PARENT/folio-main"
REPO_URL="https://github.com/fstormacq/folio.git"
BRANCH="main"
PROJECT="ix-folio"
SERVICE="app"
CONTAINER="ix-folio-app-1"
OLLAMA_CONTAINER="ix-folio-ollama-1"

fail() {
	echo "Erreur : $*" >&2
	exit 1
}

if [[ "$(id -u)" -ne 0 ]]; then
	fail "Lance ce script avec sudo."
fi

GIT_USER="${SUDO_USER:-}"
[[ -n "$GIT_USER" && "$GIT_USER" != "root" ]] || fail "Lance le script avec sudo depuis le compte TrueNAS (par exemple : sudo $0)."
command -v git >/dev/null || fail "git n'est pas installé ou introuvable."
command -v docker >/dev/null || fail "docker n'est pas installé ou introuvable."
[[ -d "$SOURCE_PARENT" ]] || fail "Dossier source introuvable : $SOURCE_PARENT"

COMPOSE_FILE="$(docker inspect "$CONTAINER" --format '{{ index .Config.Labels "com.docker.compose.project.config_files" }}' 2>/dev/null || true)"
[[ -n "$COMPOSE_FILE" && -f "$COMPOSE_FILE" ]] || fail "Impossible de retrouver le fichier Compose TrueNAS via le conteneur $CONTAINER."

if [[ -d "$SOURCE_DIR/.git" ]]; then
	CURRENT_BRANCH="$(sudo -H -u "$GIT_USER" git -C "$SOURCE_DIR" branch --show-current)"
	[[ "$CURRENT_BRANCH" == "$BRANCH" ]] || fail "La branche locale est '$CURRENT_BRANCH', pas '$BRANCH'."
	DIRTY="$(sudo -H -u "$GIT_USER" git -C "$SOURCE_DIR" status --porcelain)"
	[[ -z "$DIRTY" ]] || fail "Le dépôt contient des modifications locales. Sauvegarde-les ou nettoie le dépôt avant la mise à jour."
	echo "Récupération de origin/$BRANCH…"
	sudo -H -u "$GIT_USER" git -C "$SOURCE_DIR" pull --ff-only origin "$BRANCH"
else
	echo "Le dossier source n'est pas encore un clone Git ; initialisation du suivi…"
	WORK_DIR="$(mktemp -d "$SOURCE_PARENT/.folio-update.XXXXXX")"
	chown "$GIT_USER" "$WORK_DIR"
	sudo -H -u "$GIT_USER" git clone --depth 1 --branch "$BRANCH" "$REPO_URL" "$WORK_DIR/folio-main"
	[[ -f "$WORK_DIR/folio-main/Dockerfile" && -f "$WORK_DIR/folio-main/package.json" ]] || fail "Le dépôt cloné ne contient pas les fichiers Folio attendus."
	if [[ -e "$SOURCE_DIR" ]]; then
		BACKUP_DIR="$SOURCE_PARENT/folio-main.backup.$(date +%Y%m%d-%H%M%S)"
		mv "$SOURCE_DIR" "$BACKUP_DIR"
		echo "Ancienne copie conservée dans : $BACKUP_DIR"
	fi
	mv "$WORK_DIR/folio-main" "$SOURCE_DIR"
	rmdir "$WORK_DIR"
fi

echo "Reconstruction et redémarrage de Folio…"
docker compose -p "$PROJECT" -f "$COMPOSE_FILE" up -d --build --force-recreate "$SERVICE"

echo "État du service :"
docker compose -p "$PROJECT" -f "$COMPOSE_FILE" ps "$SERVICE"
echo "Derniers journaux :"
docker logs --tail=60 "$CONTAINER"

# Étape facultative : rappel sur l'IA locale (ne fait jamais échouer le script).
if [[ "$(docker inspect -f '{{.State.Running}}' "$OLLAMA_CONTAINER" 2>/dev/null || true)" == "true" ]]; then
	echo "Ollama est actif ($OLLAMA_CONTAINER)."
	echo "Les modèles se gèrent depuis la page admin « Réglages IA » (/admin/ia)"
	echo "ou avec : docker exec $OLLAMA_CONTAINER ollama pull <modèle>"
fi
