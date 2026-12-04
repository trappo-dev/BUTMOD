#!/bin/bash

# Stop script on any error
set -e

# =================================================================
# BUTMOD - Zero-Downtime Deployment Script
# v3.1 - With enhanced safety and self-documenting rollback
#
# This script uses a blue-green deployment strategy.
# 1. It creates a new 'release' directory for the new code.
# 2. It installs dependencies, builds, and migrates the DB.
# 3. It then atomically switches a 'current' symlink to the new release.
# 4. Finally, it reloads the apps with PM2 for zero downtime.
# =================================================================

# --- Configuration ---
# Colors for output
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

# Directory structure
RELEASES_DIR="releases"
SHARED_DIR="shared"
# CURRENT_SYMLINK is set per-environment below (current-prod / current-staging)
# so that a staging deploy never touches prod's running processes.
RELEASES_TO_KEEP=3

# Database location (stored outside of releases to persist)
DATA_DIR="/root/data"

# Target Environment Argument
TARGET_ENV=$1
if [ -z "$TARGET_ENV" ]; then
    echo -e "${RED}[ERROR] Missing environment argument.${NC}"
    echo "Usage: ./deploy.sh [prod|staging]"
    exit 1
fi

if [ "$TARGET_ENV" == "prod" ]; then
    BRANCH="main"
    PORT="41729"
    SYNC_PORT="41730"
    APP_URL="${BUTMOD_PROD_URL:-https://butmod.example.com}"
    WS_URL="${BUTMOD_PROD_WS_URL:-}"
    DEFAULT_DB_URL="postgresql://butmod:@localhost:5432/butmod_prod"
    CURRENT_SYMLINK="current-prod"
elif [ "$TARGET_ENV" == "staging" ]; then
    BRANCH="staging"
    PORT="41731"
    SYNC_PORT="41732"
    APP_URL="${BUTMOD_STAGING_URL:-https://staging.butmod.example.com}"
    WS_URL="${BUTMOD_STAGING_WS_URL:-wss://sync-staging.butmod.example.com}"
    DEFAULT_DB_URL="postgresql://butmod:@localhost:5432/butmod_staging"
    CURRENT_SYMLINK="current-staging"
else
    echo -e "${RED}[ERROR] Invalid environment. Use 'prod' or 'staging'.${NC}"
    exit 1
fi

export APP_ENV="$TARGET_ENV"
export PORT="$PORT"
export SYNC_PORT="$SYNC_PORT"

# Bot health port — explicit per env. The old shared default (41732)
# collided with the staging sync port on the same VPS.
if [ "$TARGET_ENV" == "prod" ]; then
    BOT_HEALTH_PORT="41734"
else
    BOT_HEALTH_PORT="41735"
fi
export BOT_HEALTH_PORT

# Discord webhook for deploy/health alerts (must be set in the environment)
ALERT_WEBHOOK="${ALERT_DISCORD_WEBHOOK_URL:-}"

send_deploy_alert() {
    # $1 = title, $2 = description, $3 = decimal color
    [ -z "${ALERT_WEBHOOK}" ] && return 0 # no webhook configured — skip
    curl -s -X POST -H "Content-Type: application/json" \
        -d "{\"embeds\":[{\"title\":\"$1\",\"description\":\"$2\",\"color\":$3,\"footer\":{\"text\":\"deploy.sh · ${TARGET_ENV}\"}}]}" \
        "${ALERT_WEBHOOK}" > /dev/null 2>&1 || true
}

echo -e "${BLUE}==================================================${NC}"
echo -e "${BLUE} BUTMOD DEPLOYMENT SCRIPT                         ${NC}"
echo -e "${BLUE} TARGETING ENVIRONMENT: ${YELLOW}${TARGET_ENV^^}${BLUE} (${BRANCH}) ${NC}"
echo -e "${BLUE}==================================================${NC}"

# --- Pre-flight Checks ---
# Check for required commands
if ! command -v git &> /dev/null; then
    echo -e "${RED}[ERROR] 'git' command not found. Please install it to proceed.${NC}"
    exit 1
fi
if ! command -v npm &> /dev/null; then
    echo -e "${RED}[ERROR] 'npm' command not found. Please install Node.js and npm.${NC}"
    exit 1
fi

# Check for ecosystem.config.js
if [ ! -f "ecosystem.config.js" ]; then
    echo -e "${RED}[ERROR] ecosystem.config.js not found.${NC}"
    echo "Please ensure ecosystem.config.js exists in the project root before running."
    exit 1
fi

# PRE-FLIGHT CHECK: Verify Discord OAuth & session keys exist in shared .env (if it exists)
if [ -f "shared/${TARGET_ENV}.env" ]; then
    echo -e "${YELLOW}[PRE-FLIGHT] Checking existing environment configuration...${NC}"
    if ! grep -q "DISCORD_CLIENT_SECRET=" "shared/${TARGET_ENV}.env"; then
        echo -e "${RED}[WARNING] DISCORD_CLIENT_SECRET not found in shared/${TARGET_ENV}.env${NC}"
    fi
    if ! grep -q "AUTH_SECRET=" "shared/${TARGET_ENV}.env"; then
        echo -e "${RED}[WARNING] AUTH_SECRET not found in shared/${TARGET_ENV}.env${NC}"
    fi
fi

# Install PM2 if missing
if ! command -v pm2 &> /dev/null; then
    echo -e "${YELLOW}PM2 not found. Installing globally...${NC}"
    sudo npm install -g pm2
fi

# --- 1. Setup Directories ---
echo -e "${YELLOW}[1/8] Setting up directories...${NC}"
mkdir -p ${RELEASES_DIR}
mkdir -p ${SHARED_DIR}
mkdir -p ${DATA_DIR}
mkdir -p ${DATA_DIR}/uploads/forms  # Form file uploads (persists across deploys)

# Create a new directory for this release
RELEASE_NAME=$(date +"%Y%m%d%H%M%S")
NEW_RELEASE_DIR="${RELEASES_DIR}/${RELEASE_NAME}"
mkdir -p "${NEW_RELEASE_DIR}"
echo -e "New release directory: ${GREEN}${NEW_RELEASE_DIR}${NC}"

# --- 2. Fetch Code From GitHub ---
echo -e "${YELLOW}[2/8] Fetching code from Git repository...${NC}"
REPO_URL="${BUTMOD_REPO_URL:-https://github.com/YOUR_ORG/butmod.git}"
GIT_TMP_DIR="${RELEASES_DIR}/.git_tmp_${RELEASE_NAME}"
git clone -b ${BRANCH} "${REPO_URL}" "${GIT_TMP_DIR}"

if [ ! -d "${GIT_TMP_DIR}" ]; then
    echo -e "${RED}[ERROR] Failed to clone the repository. Check Git authentication.${NC}"
    exit 1
fi

# Move the contents to the release directory
shopt -s dotglob 2>/dev/null || true
mv "${GIT_TMP_DIR}/"* "${NEW_RELEASE_DIR}/" 2>/dev/null || true
shopt -u dotglob 2>/dev/null || true

# Cleanup git dir
rm -rf "${GIT_TMP_DIR}"
echo -e "${GREEN}Code successfully checked out from branch '${BRANCH}'.${NC}"

# --- 3. Environment Configuration ---
echo -e "${YELLOW}[3/8] Configuring environment...${NC}"
SHARED_ENV_FILE="${SHARED_DIR}/${TARGET_ENV}.env"

if [ ! -f "${SHARED_ENV_FILE}" ]; then
    echo -e "${YELLOW}No existing .env file found for ${TARGET_ENV^^}. Starting first-time setup...${NC}"
    
    echo -e "${BLUE}=== ENTERING SECRETS FOR: ${TARGET_ENV^^} ===${NC}"
    read -p "Discord Bot Token [${TARGET_ENV^^}]: " DISCORD_BOT_TOKEN
    read -p "Discord Client ID [${TARGET_ENV^^}]: " CLIENT_ID
    read -p "Discord Client Secret [${TARGET_ENV^^}]: " DISCORD_CLIENT_SECRET
    read -p "Discord Guild ID [${TARGET_ENV^^}]: " GUILD_ID
    read -p "Roblox API Key - Open Cloud [${TARGET_ENV^^}]: " ROBLOX_API_KEY
    read -p "Discord Punishment Webhook URL [${TARGET_ENV^^}]: " DISCORD_PUNISHMENT_WEBHOOK
    read -p "Mistral API Key: " MISTRAL_API_KEY
    read -p "Garmin API Key: " GARMIN_API_KEY
    read -p "PostHog Project API Key: " POSTHOG_KEY
    read -p "PostHog Personal API Key - from PostHog Settings -> Personal API Keys: " POSTHOG_PERSONAL_KEY
    read -p "PostHog Project ID - number from PostHog URL e.g. 12345: " POSTHOG_PROJECT_ID
    read -p "Alert Discord Webhook URL (operational alerts — leave blank to disable): " ALERT_DISCORD_WEBHOOK
    read -p "Infra Alert Discord Webhook URL (host mem/disk/PM2-down alerts from Alertmanager — separate channel, leave blank to disable): " INFRA_ALERT_DISCORD_WEBHOOK

    # Generate automatic internal secrets
    INTERNAL_SYNC_SECRET_GEN="$(openssl rand -base64 32)"
    SYNC_WS_SECRET_GEN="$(openssl rand -base64 32)"
    VISION_JWT_SECRET_GEN="$(openssl rand -base64 32)"
    NEXTAUTH_SECRET_GEN="$(openssl rand -base64 32)"
    PROMETHEUS_METRICS_SECRET_GEN="$(openssl rand -base64 32)"
    
    read -p "PostgreSQL connection string [${TARGET_ENV^^}] (default: ${DEFAULT_DB_URL}): " DB_URL_INPUT
    DATABASE_URL_VAL="${DB_URL_INPUT:-$DEFAULT_DB_URL}"

    # Write to the shared .env file
    cat > "${SHARED_ENV_FILE}" <<EOL
# Generated by deploy.sh
DATABASE_URL="${DATABASE_URL_VAL}"
DATA_DIR="${DATA_DIR}"
PORT="${PORT}"
NEXT_PUBLIC_APP_ENV="${TARGET_ENV}"

# Discord Config
DISCORD_TOKEN="${DISCORD_BOT_TOKEN}"
DISCORD_BOT_TOKEN="${DISCORD_BOT_TOKEN}"
CLIENT_ID="${CLIENT_ID}"
NEXT_PUBLIC_DISCORD_CLIENT_ID="${CLIENT_ID}"
GUILD_ID="${GUILD_ID}"
DISCORD_PUNISHMENT_WEBHOOK="${DISCORD_PUNISHMENT_WEBHOOK}"

# Internal Secrets
INTERNAL_SYNC_SECRET="${INTERNAL_SYNC_SECRET_GEN}"
SYNC_WS_SECRET="${SYNC_WS_SECRET_GEN}"
NEXT_PUBLIC_SYNC_WS_SECRET="${SYNC_WS_SECRET_GEN}"
VISION_JWT_SECRET="${VISION_JWT_SECRET_GEN}"
PROMETHEUS_METRICS_SECRET="${PROMETHEUS_METRICS_SECRET_GEN}"

# Roblox Config
ROBLOX_API_KEY="${ROBLOX_API_KEY}"

# Dashboard Config
DASHBOARD_URL="http://127.0.0.1:${PORT}"
NEXT_PUBLIC_APP_URL="${APP_URL}"
NEXTAUTH_URL="${APP_URL}"
NEXTAUTH_SECRET="${NEXTAUTH_SECRET_GEN}"
AUTH_SECRET="${NEXTAUTH_SECRET_GEN}"
NEXT_PUBLIC_SYNC_URL="${WS_URL}"

# Discord OAuth2
DISCORD_CLIENT_SECRET="${DISCORD_CLIENT_SECRET}"

# AI Services
MISTRAL_API_KEY="${MISTRAL_API_KEY}"

# External APIs
GARMIN_API_URL="${GARMIN_API_URL:-}"
GARMIN_API_KEY="${GARMIN_API_KEY}"

# PostHog Analytics
NEXT_PUBLIC_POSTHOG_KEY="${POSTHOG_KEY}"
NEXT_PUBLIC_POSTHOG_HOST="${NEXT_PUBLIC_POSTHOG_HOST:-https://eu.i.posthog.com}"
POSTHOG_PERSONAL_API_KEY="${POSTHOG_PERSONAL_KEY}"
POSTHOG_PROJECT_ID="${POSTHOG_PROJECT_ID}"

# Legal
NEXT_PUBLIC_LEGAL_URL="/legal"

# Operational Alerting
ALERT_DISCORD_WEBHOOK_URL="${ALERT_DISCORD_WEBHOOK}"
INFRA_ALERT_DISCORD_WEBHOOK_URL="${INFRA_ALERT_DISCORD_WEBHOOK}"
EOL
    echo -e "${GREEN}New environment file created and saved in '${SHARED_DIR}/'.${NC}"
else
    echo -e "${GREEN}Existing environment file found in '${SHARED_DIR}/'.${NC}"
    # Ensure DATABASE_URL is set (PostgreSQL — not auto-generated, prompt if missing)
    if ! grep -q "DATABASE_URL=" "${SHARED_ENV_FILE}" || grep -q 'DATABASE_URL=""' "${SHARED_ENV_FILE}"; then
        echo -e "${RED}[MISSING] DATABASE_URL not set in ${TARGET_ENV^^} .env${NC}"
        read -p "PostgreSQL connection string (e.g. postgresql://butmod:pass@localhost:5432/butmod_prod): " DB_URL_INPUT
        sed -i '/^DATABASE_URL=/d' "${SHARED_ENV_FILE}" 2>/dev/null || true
        echo "DATABASE_URL=\"${DB_URL_INPUT}\"" >> "${SHARED_ENV_FILE}"
    fi
    if ! grep -q "PORT=" "${SHARED_ENV_FILE}"; then
        echo "PORT=\"$PORT\"" >> "${SHARED_ENV_FILE}"
    fi
    
    # Check for missing secrets and prompt if needed
    echo "Checking for missing environment variables..."
    
    # Auto-generated secrets
    if ! grep -q "VISION_JWT_SECRET=" "${SHARED_ENV_FILE}" || grep -q 'VISION_JWT_SECRET=""' "${SHARED_ENV_FILE}"; then
        echo "Adding missing VISION_JWT_SECRET..."
        sed -i '/^VISION_JWT_SECRET=/d' "${SHARED_ENV_FILE}" 2>/dev/null || true
        echo "VISION_JWT_SECRET=\"$(openssl rand -base64 32)\"" >> "${SHARED_ENV_FILE}"
    fi
    if ! grep -q "NEXTAUTH_SECRET=" "${SHARED_ENV_FILE}" || grep -q 'NEXTAUTH_SECRET=""' "${SHARED_ENV_FILE}"; then
        echo "Adding missing NEXTAUTH_SECRET..."
        sed -i '/^NEXTAUTH_SECRET=/d' "${SHARED_ENV_FILE}" 2>/dev/null || true
        echo "NEXTAUTH_SECRET=\"$(openssl rand -base64 32)\"" >> "${SHARED_ENV_FILE}"
    fi
    if ! grep -q "INTERNAL_SYNC_SECRET=" "${SHARED_ENV_FILE}" || grep -q 'INTERNAL_SYNC_SECRET=""' "${SHARED_ENV_FILE}"; then
        echo "Adding missing INTERNAL_SYNC_SECRET..."
        sed -i '/^INTERNAL_SYNC_SECRET=/d' "${SHARED_ENV_FILE}" 2>/dev/null || true
        echo "INTERNAL_SYNC_SECRET=\"$(openssl rand -base64 32)\"" >> "${SHARED_ENV_FILE}"
    fi
    if ! grep -q "PROMETHEUS_METRICS_SECRET=" "${SHARED_ENV_FILE}" || grep -q 'PROMETHEUS_METRICS_SECRET=""' "${SHARED_ENV_FILE}"; then
        echo "Adding missing PROMETHEUS_METRICS_SECRET..."
        sed -i '/^PROMETHEUS_METRICS_SECRET=/d' "${SHARED_ENV_FILE}" 2>/dev/null || true
        echo "PROMETHEUS_METRICS_SECRET=\"$(openssl rand -base64 32)\"" >> "${SHARED_ENV_FILE}"
    fi
    if ! grep -q "SYNC_WS_SECRET=" "${SHARED_ENV_FILE}" || grep -q 'SYNC_WS_SECRET=""' "${SHARED_ENV_FILE}"; then
        echo "Adding missing SYNC_WS_SECRET..."
        NEW_WS_SECRET="$(openssl rand -base64 32)"
        sed -i '/^SYNC_WS_SECRET=/d' "${SHARED_ENV_FILE}" 2>/dev/null || true
        sed -i '/^NEXT_PUBLIC_SYNC_WS_SECRET=/d' "${SHARED_ENV_FILE}" 2>/dev/null || true
        echo "SYNC_WS_SECRET=\"${NEW_WS_SECRET}\"" >> "${SHARED_ENV_FILE}"
        echo "NEXT_PUBLIC_SYNC_WS_SECRET=\"${NEW_WS_SECRET}\"" >> "${SHARED_ENV_FILE}"
    fi
    
    
    # Discord Config
    if ! grep -q "DISCORD_TOKEN=" "${SHARED_ENV_FILE}" && ! grep -q "DISCORD_BOT_TOKEN=" "${SHARED_ENV_FILE}"; then
        read -p "Missing Discord Bot Token [${TARGET_ENV^^}]: " VAL
        echo "DISCORD_TOKEN=\"$VAL\"" >> "${SHARED_ENV_FILE}"
        echo "DISCORD_BOT_TOKEN=\"$VAL\"" >> "${SHARED_ENV_FILE}"
    fi
    if ! grep -q "CLIENT_ID=" "${SHARED_ENV_FILE}"; then
        read -p "Missing Discord Client ID [${TARGET_ENV^^}]: " VAL
        echo "CLIENT_ID=\"$VAL\"" >> "${SHARED_ENV_FILE}"
    fi
    if ! grep -q "GUILD_ID=" "${SHARED_ENV_FILE}"; then
        read -p "Missing Discord Guild ID [${TARGET_ENV^^}]: " VAL
        echo "GUILD_ID=\"$VAL\"" >> "${SHARED_ENV_FILE}"
    fi
    if ! grep -q "DISCORD_PUNISHMENT_WEBHOOK=" "${SHARED_ENV_FILE}"; then
        read -p "Missing Discord Punishment Webhook URL [${TARGET_ENV^^}]: " VAL
        echo "DISCORD_PUNISHMENT_WEBHOOK=\"$VAL\"" >> "${SHARED_ENV_FILE}"
    fi
    # Operational alert webhook — prompt only if absent entirely (blank is a valid
    # "alerts disabled" choice, so don't re-prompt once the key exists).
    if ! grep -q "ALERT_DISCORD_WEBHOOK_URL=" "${SHARED_ENV_FILE}"; then
        read -p "Alert Discord Webhook URL (operational alerts — leave blank to disable): " VAL
        echo "ALERT_DISCORD_WEBHOOK_URL=\"$VAL\"" >> "${SHARED_ENV_FILE}"
    fi
    if ! grep -q "INFRA_ALERT_DISCORD_WEBHOOK_URL=" "${SHARED_ENV_FILE}"; then
        read -p "Infra Alert Discord Webhook URL (host mem/disk/PM2-down alerts from Alertmanager — separate channel, leave blank to disable): " VAL
        echo "INFRA_ALERT_DISCORD_WEBHOOK_URL=\"$VAL\"" >> "${SHARED_ENV_FILE}"
    fi

    # Discord OAuth2 & Session Secret
    if ! grep -q "DISCORD_CLIENT_SECRET=" "${SHARED_ENV_FILE}"; then
        read -p "Discord Client Secret [${TARGET_ENV^^}] - DISCORD_CLIENT_SECRET: " VAL
        echo "DISCORD_CLIENT_SECRET=\"$VAL\"" >> "${SHARED_ENV_FILE}"
    fi
    if ! grep -q "AUTH_SECRET=" "${SHARED_ENV_FILE}" || grep -q 'AUTH_SECRET=""' "${SHARED_ENV_FILE}"; then
        echo "Adding missing AUTH_SECRET..."
        sed -i '/^AUTH_SECRET=/d' "${SHARED_ENV_FILE}" 2>/dev/null || true
        echo "AUTH_SECRET=\"$(openssl rand -base64 32)\"" >> "${SHARED_ENV_FILE}"
    fi
    
    # External API Keys
    if ! grep -q "ROBLOX_API_KEY=" "${SHARED_ENV_FILE}"; then
        read -p "Missing Roblox API Key - Open Cloud: " VAL
        echo "ROBLOX_API_KEY=\"$VAL\"" >> "${SHARED_ENV_FILE}"
    fi
    if ! grep -q "MISTRAL_API_KEY=" "${SHARED_ENV_FILE}"; then
        read -p "Missing Mistral API Key: " VAL
        echo "MISTRAL_API_KEY=\"$VAL\"" >> "${SHARED_ENV_FILE}"
    fi
    if ! grep -q "GARMIN_API_KEY=" "${SHARED_ENV_FILE}"; then
        read -p "Missing Garmin API Key: " VAL
        echo "GARMIN_API_KEY=\"$VAL\"" >> "${SHARED_ENV_FILE}"
    fi
    if ! grep -q "NEXT_PUBLIC_POSTHOG_KEY=" "${SHARED_ENV_FILE}"; then
        read -p "Missing PostHog Project API Key: " VAL
        echo "NEXT_PUBLIC_POSTHOG_KEY=\"$VAL\"" >> "${SHARED_ENV_FILE}"
    fi
    
    # Auto-set URLs if missing or invalid based on branch target
    if ! grep -q "DASHBOARD_URL=" "${SHARED_ENV_FILE}"; then
        echo "DASHBOARD_URL=\"http://127.0.0.1:${PORT}\"" >> "${SHARED_ENV_FILE}"
    fi

    if grep -q "NEXT_PUBLIC_APP_URL=" "${SHARED_ENV_FILE}"; then
        sed -i "s|^NEXT_PUBLIC_APP_URL=.*|NEXT_PUBLIC_APP_URL=\"${APP_URL}\"|" "${SHARED_ENV_FILE}"
    else
        echo "NEXT_PUBLIC_APP_URL=\"${APP_URL}\"" >> "${SHARED_ENV_FILE}"
    fi

    if grep -q "NEXTAUTH_URL=" "${SHARED_ENV_FILE}"; then
        sed -i "s|^NEXTAUTH_URL=.*|NEXTAUTH_URL=\"${APP_URL}\"|" "${SHARED_ENV_FILE}"
    else
        echo "NEXTAUTH_URL=\"${APP_URL}\"" >> "${SHARED_ENV_FILE}"
    fi

    if [ -n "$WS_URL" ]; then
        if grep -q "NEXT_PUBLIC_SYNC_URL=" "${SHARED_ENV_FILE}"; then
            sed -i "s|^NEXT_PUBLIC_SYNC_URL=.*|NEXT_PUBLIC_SYNC_URL=\"${WS_URL}\"|" "${SHARED_ENV_FILE}"
        else
            echo "NEXT_PUBLIC_SYNC_URL=\"${WS_URL}\"" >> "${SHARED_ENV_FILE}"
        fi
    fi
    if ! grep -q "NEXT_PUBLIC_POSTHOG_HOST=" "${SHARED_ENV_FILE}"; then
        echo "NEXT_PUBLIC_POSTHOG_HOST=\"https://eu.i.posthog.com\"" >> "${SHARED_ENV_FILE}"
    fi
    if ! grep -q "NEXT_PUBLIC_LEGAL_URL=" "${SHARED_ENV_FILE}"; then
        echo "NEXT_PUBLIC_LEGAL_URL=\"/legal\"" >> "${SHARED_ENV_FILE}"
    fi
    if ! grep -q "DATA_DIR=" "${SHARED_ENV_FILE}"; then
        echo "DATA_DIR=\"${DATA_DIR}\"" >> "${SHARED_ENV_FILE}"
    fi
    # PostHog Status Dashboard keys
    if ! grep -q "POSTHOG_PERSONAL_API_KEY=" "${SHARED_ENV_FILE}"; then
        read -p "Missing PostHog Personal API Key - for status dashboard: " VAL
        echo "POSTHOG_PERSONAL_API_KEY=\"$VAL\"" >> "${SHARED_ENV_FILE}"
    fi
    if grep -q "POSTHOG_PROJECT_ID=" "${SHARED_ENV_FILE}"; then
        sed -i "s|^POSTHOG_PROJECT_ID=.*|POSTHOG_PROJECT_ID=\"${VAL}\"|" "${SHARED_ENV_FILE}"
    else
        echo "POSTHOG_PROJECT_ID=\"${VAL}\"" >> "${SHARED_ENV_FILE}"
    fi

    if grep -q "NEXT_PUBLIC_APP_ENV=" "${SHARED_ENV_FILE}"; then
        sed -i "s|^NEXT_PUBLIC_APP_ENV=.*|NEXT_PUBLIC_APP_ENV=\"${TARGET_ENV}\"|" "${SHARED_ENV_FILE}"
    else
        echo "NEXT_PUBLIC_APP_ENV=\"${TARGET_ENV}\"" >> "${SHARED_ENV_FILE}"
    fi
    
    echo -e "${GREEN}All required environment variables verified.${NC}"
fi

# FINAL VALIDATION: Absolutely ensure Discord OAuth keys exist before proceeding
echo ""
echo -e "${YELLOW}[FINAL CHECK] Verifying Discord OAuth & session keys for ${TARGET_ENV^^}...${NC}"
if ! grep -q "DISCORD_CLIENT_SECRET=" "${SHARED_ENV_FILE}"; then
    echo -e "${RED}[CRITICAL] DISCORD_CLIENT_SECRET is MISSING from ${TARGET_ENV^^} .env file!${NC}"
    read -p "Enter your Discord Client Secret for ${TARGET_ENV^^} - DISCORD_CLIENT_SECRET: " DISCORD_CS
    sed -i "/^DISCORD_CLIENT_SECRET=/d" "${SHARED_ENV_FILE}" 2>/dev/null || true
    echo "DISCORD_CLIENT_SECRET=\"${DISCORD_CS}\"" >> "${SHARED_ENV_FILE}"
    echo -e "${GREEN}Added DISCORD_CLIENT_SECRET for ${TARGET_ENV^^}${NC}"
fi

if ! grep -q "AUTH_SECRET=" "${SHARED_ENV_FILE}"; then
    echo "AUTH_SECRET=\"$(openssl rand -base64 32)\"" >> "${SHARED_ENV_FILE}"
fi

echo -e "${GREEN}[OK] Auth keys verified and present in configuration.${NC}"
echo ""

# Show what DATABASE_URL is configured to (don't auto-overwrite)
echo "Verifying DATABASE_URL in .env..."
if grep -q "DATABASE_URL=" "${SHARED_ENV_FILE}"; then
    CURRENT_DB_URL=$(grep '^DATABASE_URL=' "${SHARED_ENV_FILE}")
    echo -e "${GREEN}DATABASE_URL configured: ${CURRENT_DB_URL}${NC}"
else
    echo -e "${RED}[ERROR] DATABASE_URL not found in ${SHARED_ENV_FILE}!${NC}"
    exit 1
fi

# Copy the shared .env to ALL required locations in the new release
echo "Copying .env to all required locations..."
cp "${SHARED_ENV_FILE}" "${NEW_RELEASE_DIR}/.env"
cp "${SHARED_ENV_FILE}" "${NEW_RELEASE_DIR}/dashboard/.env"
cp "${SHARED_ENV_FILE}" "${NEW_RELEASE_DIR}/dashboard/.env.local"
cp "${SHARED_ENV_FILE}" "${NEW_RELEASE_DIR}/bot/.env"
echo -e "${GREEN}Copied .env to: root, dashboard, dashboard/.env.local, and bot${NC}"

# CRITICAL VALIDATION: Verify Auth keys are in the deployed .env files
echo ""
echo -e "${YELLOW}[VALIDATION] Verifying auth keys in deployed files...${NC}"
AUTH_ISSUES=false

for ENV_LOCATION in "${NEW_RELEASE_DIR}/.env" "${NEW_RELEASE_DIR}/dashboard/.env" "${NEW_RELEASE_DIR}/dashboard/.env.local"; do
    if [ -f "$ENV_LOCATION" ]; then
        if ! grep -q "DISCORD_CLIENT_SECRET=" "$ENV_LOCATION"; then
            echo -e "${RED}[ERROR] DISCORD_CLIENT_SECRET missing in $ENV_LOCATION${NC}"
            AUTH_ISSUES=true
        fi
        if ! grep -q "AUTH_SECRET=" "$ENV_LOCATION"; then
            echo -e "${RED}[ERROR] AUTH_SECRET missing in $ENV_LOCATION${NC}"
            AUTH_ISSUES=true
        fi
    else
        echo -e "${RED}[ERROR] .env file not found at $ENV_LOCATION${NC}"
        AUTH_ISSUES=true
    fi
done

if [ "$AUTH_ISSUES" = true ]; then
    echo ""
    echo -e "${RED}[CRITICAL] Auth keys are missing or incomplete!${NC}"
    echo "Please update shared/${TARGET_ENV}.env with the correct keys and run deploy.sh again."
    exit 1
fi

echo -e "${GREEN}[OK] All auth keys verified in deployed files.${NC}"

# Pick up the alert webhook from the shared env file for THIS run's deploy
# alerts (ALERT_WEBHOOK was resolved from the environment before the env file
# existed). Env value already in the environment still takes precedence.
if [ -z "${ALERT_WEBHOOK}" ] && [ -f "${SHARED_ENV_FILE}" ]; then
    ALERT_WEBHOOK="$(grep -E '^ALERT_DISCORD_WEBHOOK_URL=' "${SHARED_ENV_FILE}" | tail -1 | cut -d= -f2- | sed 's/^"//; s/"$//')"
fi

# --- 4. Install Dependencies ---
echo -e "${YELLOW}[4/8] Installing dependencies - this may take a moment...${NC}"

# Store the project root before changing directories
PROJECT_ROOT=$(pwd)

cd "${PROJECT_ROOT}/${NEW_RELEASE_DIR}"
npm install --silent --production=false 2>&1 | tail -5 || true
echo "Installing Dashboard dependencies..."
cd "${PROJECT_ROOT}/${NEW_RELEASE_DIR}/dashboard" && npm install --silent --production=false 2>&1 | tail -5 || true
echo "Installing Bot dependencies..."
cd "${PROJECT_ROOT}/${NEW_RELEASE_DIR}/bot" && npm install --silent --production=false 2>&1 | tail -5 || true
cd "${PROJECT_ROOT}"
echo -e "${GREEN}All dependencies installed.${NC}"

# --- 5. Database Setup ---
echo -e "${YELLOW}[5/8] Setting up database...${NC}"

# PROJECT_ROOT was already set in step 4

# Read DATABASE_URL from the shared env file so prisma uses the correct PostgreSQL connection
export DATABASE_URL=$(grep '^DATABASE_URL=' "${SHARED_ENV_FILE}" | sed 's/^DATABASE_URL="\(.*\)"$/\1/')
echo "DATABASE_URL: ${DATABASE_URL}"

# Apply any pending migrations (idempotent — safe to run on every deploy)
cd "${PROJECT_ROOT}/${NEW_RELEASE_DIR}/dashboard"
echo "Applying migrations..."
npx prisma migrate deploy
echo -e "${GREEN}Database setup complete.${NC}"

# Return to project root
cd "${PROJECT_ROOT}"

# Sync prisma schema to bot and generate clients
echo "Syncing Prisma schema to bot..."
PRISMA_SCHEMA="${PROJECT_ROOT}/${NEW_RELEASE_DIR}/dashboard/prisma/schema.prisma"

# Debug: Show what we're looking for
echo "Looking for prisma schema at: ${PRISMA_SCHEMA}"
ls -la "${PROJECT_ROOT}/${NEW_RELEASE_DIR}/" 2>/dev/null || echo "Release dir not found"

if [ -f "${PRISMA_SCHEMA}" ]; then
    mkdir -p "${PROJECT_ROOT}/${NEW_RELEASE_DIR}/bot/prisma"
    cp "${PRISMA_SCHEMA}" "${PROJECT_ROOT}/${NEW_RELEASE_DIR}/bot/prisma/schema.prisma"
    echo "Prisma schema copied to bot."
else
    echo -e "${RED}[ERROR] Prisma schema not found at ${PRISMA_SCHEMA}${NC}"
    echo "Contents of release directory:"
    ls -la "${PROJECT_ROOT}/${NEW_RELEASE_DIR}/"
    if [ -d "${PROJECT_ROOT}/${NEW_RELEASE_DIR}/dashboard" ]; then
        echo "Contents of dashboard directory:"
        ls -la "${PROJECT_ROOT}/${NEW_RELEASE_DIR}/dashboard/"
    fi
    exit 1
fi

echo "Generating Prisma Clients..."
cd "${PROJECT_ROOT}/${NEW_RELEASE_DIR}/dashboard" && npx prisma generate
cd "${PROJECT_ROOT}/${NEW_RELEASE_DIR}/bot" && npx prisma generate
cd "${PROJECT_ROOT}"
echo -e "${GREEN}Prisma clients generated.${NC}"

# --- 6. Build Projects ---
echo -e "${YELLOW}[6/8] Building Dashboard project...${NC}"
cd "${PROJECT_ROOT}/${NEW_RELEASE_DIR}/dashboard"
# If build fails, script will exit thanks to 'set -e'
npm run build
echo -e "${GREEN}Dashboard build complete.${NC}"
cd "${PROJECT_ROOT}"

# --- 7. Go Live! ---
echo -e "${YELLOW}[7/8] Activating new release...${NC}"

# Make sure we're in the project root
cd "${PROJECT_ROOT}"

# Create absolute path for symlink
FULL_NEW_RELEASE_PATH="${PROJECT_ROOT}/${NEW_RELEASE_DIR}"

# Atomically switch the 'current' symlink to the new release directory
# Remove old symlink first, then create new one
rm -f "${CURRENT_SYMLINK}"
ln -sfn "${FULL_NEW_RELEASE_PATH}" "${CURRENT_SYMLINK}"

echo -e "Symlink '${CURRENT_SYMLINK}' now points to ${GREEN}${FULL_NEW_RELEASE_PATH}${NC}"

# Verify symlink is correct
echo "Verifying symlink:"
ls -la "${CURRENT_SYMLINK}"

# Use PM2 to restart only the TARGET environment's apps.
# We export APP_ENV so ecosystem.config.js generates the right process names and cwd.
echo "Restarting applications for ${TARGET_ENV^^} with PM2..."
pm2 delete butmod-dashboard-${TARGET_ENV} 2>/dev/null || true
pm2 delete butmod-bot-${TARGET_ENV} 2>/dev/null || true
pm2 delete butmod-sync-${TARGET_ENV} 2>/dev/null || true

# Clean up legacy PM2 naming (pre-per-env-symlink era)
if [ "$TARGET_ENV" == "prod" ]; then
    pm2 delete butmod-dashboard 2>/dev/null || true
    pm2 delete butmod-bot 2>/dev/null || true
    pm2 delete butmod-sync 2>/dev/null || true
fi

# Start only this environment's processes.
# APP_ENV is already exported above; ecosystem.config.js reads it to build
# process names and the correct current-${TARGET_ENV} symlink path.
pm2 start ecosystem.config.js
pm2 save

# Ensure PM2 log rotation is configured (unrotated logs previously grew unbounded)
if ! pm2 ls | grep -q "pm2-logrotate"; then
    echo "Installing pm2-logrotate..."
    pm2 install pm2-logrotate || true
fi
pm2 set pm2-logrotate:max_size 20M > /dev/null 2>&1 || true
pm2 set pm2-logrotate:retain 14 > /dev/null 2>&1 || true
pm2 set pm2-logrotate:compress true > /dev/null 2>&1 || true

# --- Health gate: verify the new release actually came up ---
# A deploy that crash-loops used to look identical to a successful one.
echo -e "${YELLOW}Verifying service health...${NC}"

wait_for_health() {
    # $1 = name, $2 = url, $3 = max attempts (2s apart)
    local name="$1" url="$2" attempts="${3:-30}"
    for i in $(seq 1 "$attempts"); do
        if curl -sf --max-time 3 "$url" > /dev/null 2>&1; then
            echo -e "  ${GREEN}✓ ${name} healthy${NC} (${url})"
            return 0
        fi
        sleep 2
    done
    echo -e "  ${RED}✗ ${name} FAILED health check${NC} (${url})"
    return 1
}

HEALTH_FAILED=""
wait_for_health "dashboard" "http://localhost:${PORT}/api/health" 45 || HEALTH_FAILED="${HEALTH_FAILED} dashboard"
wait_for_health "sync"      "http://localhost:${SYNC_PORT}/health" 15 || HEALTH_FAILED="${HEALTH_FAILED} sync"
wait_for_health "bot"       "http://localhost:${BOT_HEALTH_PORT}/health" 30 || HEALTH_FAILED="${HEALTH_FAILED} bot"

if [ -n "${HEALTH_FAILED}" ]; then
    echo -e "${RED}==================================================${NC}"
    echo -e "${RED} DEPLOYMENT FAILED HEALTH CHECK:${HEALTH_FAILED}${NC}"
    echo -e "${RED} Check 'pm2 logs' — consider rolling back (see bottom of this script).${NC}"
    echo -e "${RED}==================================================${NC}"
    send_deploy_alert "🔴 Deploy to ${TARGET_ENV} FAILED health check" "Unhealthy services:${HEALTH_FAILED}\nRelease: ${NEW_RELEASE_DIR}\nCheck pm2 logs and consider rolling back." 15680580
    exit 1
fi

send_deploy_alert "🟢 Deployed to ${TARGET_ENV}" "Release ${NEW_RELEASE_DIR} is live and all services passed health checks." 4443211
echo -e "${GREEN}Applications reloaded successfully! Your new version is LIVE.${NC}"

# --- 8. Cleanup ---
echo -e "${YELLOW}[8/8] Cleaning up old releases...${NC}"
# Cleanup must consider only timestamped release directories, and must never
# delete either environment's active release. Archives and unrelated directories
# do not count toward retention.
node "${FULL_NEW_RELEASE_PATH}/scripts/cleanup-releases.cjs" "${PROJECT_ROOT}" "${RELEASES_TO_KEEP}"

echo -e "${BLUE}==================================================${NC}"
echo -e "${GREEN}   🚀 DEPLOYMENT COMPLETE! 🚀   ${NC}"
echo -e "${BLUE}==================================================${NC}"
echo ""
echo "Useful commands:"
echo "  pm2 logs          - View live application logs"
echo "  pm2 status        - Show service status"
echo ""


# =================================================================
# EMERGENCY ROLLBACK INSTRUCTIONS
#
# If the new release is broken, you can quickly roll back.
#
# 1. List previous successful releases:
#    ls -l releases
#
# 2. Pick the timestamp of the last good version (e.g., 20251230120000)
#    and run this command to point 'current' back to it:
#
#    ln -sfn releases/PASTE_TIMESTAMP_HERE current
#
# 3. Reload the apps to switch back to the old code:
#    pm2 reload all
#
# =================================================================
