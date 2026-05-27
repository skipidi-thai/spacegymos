#!/bin/bash
# ============================================================================
# SpaceGym OS - Development & Production Setup Script
# ============================================================================
# This script helps set up and verify dev vs production environments

set -e

echo "======================================================"
echo "SpaceGym OS - Environment Setup & Verification"
echo "======================================================"
echo ""

# Color codes for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Function to print section headers
print_header() {
    echo ""
    echo -e "${BLUE}========== $1 ==========${NC}"
}

# Function to print success
print_success() {
    echo -e "${GREEN}✓ $1${NC}"
}

# Function to print warning
print_warning() {
    echo -e "${YELLOW}⚠ $1${NC}"
}

# Function to print error
print_error() {
    echo -e "${RED}✗ $1${NC}"
}

# ============================================================================
# 1. Check prerequisites
# ============================================================================
print_header "Checking Prerequisites"

command -v node >/dev/null 2>&1 || { print_error "Node.js is not installed"; exit 1; }
print_success "Node.js $(node --version)"

command -v npm >/dev/null 2>&1 || { print_error "npm is not installed"; exit 1; }
print_success "npm $(npm --version)"

command -v git >/dev/null 2>&1 || { print_error "git is not installed"; exit 1; }
print_success "git $(git --version)"

if [ -f "firebase.json" ]; then
    print_success "firebase.json found"
else
    print_error "firebase.json not found"
    exit 1
fi

if [ -f ".firebaserc" ]; then
    print_success ".firebaserc found"
else
    print_error ".firebaserc not found"
    exit 1
fi

# ============================================================================
# 2. Check environment files
# ============================================================================
print_header "Checking Environment Files"

if [ -f ".env" ]; then
    print_success ".env file found"
    ENV_SIZE=$(wc -c < .env)
    print_success ".env size: $ENV_SIZE bytes"
else
    print_warning ".env file not found (required for development)"
fi

if [ -f ".env.example" ]; then
    print_success ".env.example file found"
else
    print_warning ".env.example file missing"
fi

# ============================================================================
# 3. Verify NODE_ENV in scripts
# ============================================================================
print_header "Verifying NODE_ENV in package.json scripts"

if grep -q '"dev": "NODE_ENV=development' package.json; then
    print_success "dev script has NODE_ENV=development"
else
    print_error "dev script missing NODE_ENV=development"
fi

if grep -q '"build": "NODE_ENV=production' package.json; then
    print_success "build script has NODE_ENV=production"
else
    print_error "build script missing NODE_ENV=production"
fi

if grep -q '"start": "NODE_ENV=production' package.json; then
    print_success "start script has NODE_ENV=production"
else
    print_error "start script missing NODE_ENV=production"
fi

# ============================================================================
# 4. Verify TypeScript configuration
# ============================================================================
print_header "Verifying TypeScript Configuration"

if grep -q '"target": "ES2017"' tsconfig.json; then
    print_success "Root tsconfig.json target: ES2017"
else
    print_warning "Root tsconfig.json has different target"
fi

if grep -q '"target": "ES2020"' functions/tsconfig.json; then
    print_success "Functions tsconfig.json target: ES2020"
else
    print_warning "Functions tsconfig.json has different target"
fi

# ============================================================================
# 5. Verify Firebase Admin configuration
# ============================================================================
print_header "Verifying Firebase Configuration"

PROJECT_ID=$(grep -o '"project_id": "[^"]*"' .firebaserc | cut -d'"' -f4)
if [ -z "$PROJECT_ID" ]; then
    DEFAULT=$(jq -r '.projects.default' .firebaserc 2>/dev/null || echo "not-found")
    print_success "Firebase default project: $DEFAULT"
else
    print_success "Firebase project: $PROJECT_ID"
fi

if grep -q '"region": "asia-southeast1"' functions/src/index.ts; then
    print_success "Functions region: asia-southeast1"
else
    print_warning "Functions region not found or different"
fi

# ============================================================================
# 6. Check critical environment variables
# ============================================================================
print_header "Checking Critical Environment Variables"

if [ -f ".env" ]; then
    if grep -q "NEXT_PUBLIC_FIREBASE_PROJECT_ID" .env; then
        PROJECT=$(grep "NEXT_PUBLIC_FIREBASE_PROJECT_ID" .env | cut -d'=' -f2)
        print_success "NEXT_PUBLIC_FIREBASE_PROJECT_ID: $PROJECT"
    else
        print_warning "NEXT_PUBLIC_FIREBASE_PROJECT_ID not set"
    fi
    
    if grep -q "GEMINI_API_KEY" .env; then
        print_success "GEMINI_API_KEY is set"
    else
        print_warning "GEMINI_API_KEY not set (Genkit will not work)"
    fi
fi

# ============================================================================
# 7. Display dev vs production differences
# ============================================================================
print_header "Dev vs Production Configuration"

echo ""
echo -e "${BLUE}Development Mode (npm run dev):${NC}"
echo "  • NODE_ENV=development"
echo "  • Port: 9002"
echo "  • Firebase: Uses firebaseConfig from .env"
echo "  • Genkit: Uses gemini-2.5-flash with debug logging"
echo "  • Admin SDK: Uses Application Default Credentials"
echo ""

echo -e "${BLUE}Production Mode (npm run start):${NC}"
echo "  • NODE_ENV=production"
echo "  • Port: 3000 (default)"
echo "  • Firebase: Uses App Hosting auto-injected config"
echo "  • Genkit: Uses gemini-2.5-flash with info logging"
echo "  • Admin SDK: Uses Service Account from Secret Manager"
echo ""

# ============================================================================
# 8. Provide next steps
# ============================================================================
print_header "Next Steps"

echo ""
echo "To start development:"
echo -e "${GREEN}  npm install${NC}"
echo -e "${GREEN}  npm run dev${NC}"
echo ""

echo "To build for production:"
echo -e "${GREEN}  npm run build${NC}"
echo -e "${GREEN}  npm start${NC}"
echo ""

echo "To test production build locally:"
echo -e "${GREEN}  npm run build${NC}"
echo -e "${GREEN}  NODE_ENV=production npm start${NC}"
echo ""

echo "To deploy to Firebase App Hosting:"
echo -e "${GREEN}  firebase deploy${NC}"
echo ""

print_success "Environment setup verification complete!"
