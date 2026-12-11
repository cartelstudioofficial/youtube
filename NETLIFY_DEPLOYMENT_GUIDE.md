# CARTEL PLAY - Netlify Deployment Guide

## Overview
This guide explains how to deploy CARTEL PLAY to Netlify. The project is a fullstack monorepo with:
- **Frontend**: React + Vite (port 5173) → static hosting on Netlify
- **Backend**: Express + PGlite + WebSockets (port 5174) → Netlify Functions

## Prerequisites
1. Netlify account (https://netlify.com)
2. Firebase project configured (cartel-play, G-910N9L846T)
3. Google Sign-In enabled in Firebase Console

## Step 1: Push to GitHub
Push your code to a GitHub repository. Netlify pulls from Git.

```bash
# Example git commands
git init
git add .
git commit -m "Initial commit"
# Create a repo on GitHub and push
git remote add origin git@github.com:your-username/cartel-play.git
git branch -M main
git push -u origin main
```

## Step 2: Netlify Configuration

### 2a. Create netlify.toml
I've already created `netlify.toml` at the root. It configures:

- **Build command**: `npm run build -w web` (builds the React app)
- **Publish directory**: `web/dist` (the built static files)
- **Functions directory**: `server/dist/functions` (serverless functions)
- **SPA redirects**: All routes → `/index.html` for client-side routing

### 2b. Set Environment Variables in Netlify
Go to Netlify → Site → Site settings → Build & deploy → Environment variables, and add:

```
VITE_FIREBASE_API_KEY=AIzaSyCpB6oOnPn4eHd5G_0Xle3e5mSTd1gsDZI
VITE_FIREBASE_AUTH_DOMAIN=cartel-play.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=cartel-play
VITE_FIREBASE_STORAGE_BUCKET=cartel-play.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=47286939136
VITE_FIREBASE_APP_ID=1:47286939136:web:c3e840413abb67f0f7f2e5
VITE_FIREBASE_MEASUREMENT_ID=G-910N9L846T

# Optional: disable analytics in development
VITE_FIREBASE_ANALYTICS=false

# Required for Google Sign-In
GOOGLE_CLIENT_ID=47286939136-svot13dglv6hsid09h2qfnhh86b2867u.apps.googleusercontent.com
```

### 2c. Google Sign-In Configuration
1. Go to Firebase Console → Authentication → Sign-in method
2. Enable **Google** provider
3. Add your Netlify domain to **Authorized domains**:
   - `*.netlify.app`
   - Your custom domain if you have one
4. Add the Netlify domain to **Authorized redirect URIs**:
   - `https://your-site.netlify.app/__/auth/handler`

## Step 3: Deploy

### Option A: Netlify Drag & Drop
1. Build locally: `npm run build`
2. Drag the `web/dist` folder to Netlify's "Drag and drop deployments" area
3. Or connect your GitHub repo and let Netlify build automatically

### Option B: GitHub Integration
1. Connect your GitHub repo to Netlify (https://app.netlify.com/drop)
2. Netlify will auto-detect the `netlify.toml`
3. Click "Deploy site"

## Step 4: Post-Deployment Checklist

### 4a. Verify the Frontend
- Visit your Netlify URL
- Should see pure black canvas with pale lavender washes
- Navigation works (Discover, Browse, Big screen, Mobile, Console)
- Google Sign-In button works (opens Google account chooser)
- Manual login with admin credentials works

### 4b. Google Sign-In Setup
- Click "Continue with Google"
- Should open Google's real account chooser
- After selecting account, should land on `/admin`
- If token rejection: ensure Google provider is enabled and domain is authorized

### 4c. Three-Mode Chooser
- Click "Console" on any game → should show console session code
- Click "Big screen" → should show big screen instructions
- Click "Mobile" → should show mobile touch controls notice

### 4d. Firebase Analytics
- Open browser dev tools → Application → Cookies
- Should see `_ga` and `_ga_G-910N9L846T` cookies (production only)
- Dev mode: no analytics, zero console errors

## Step 5: Backend (Express Server)

The Express server runs as a Netlify Function. Key points:

### 5a. Function Location
- `server/dist/functions/index.mjs` - this is the Netlify Function
- Netlify automatically deploys functions from this directory

### 5b. Function Behavior
- Handles ALL HTTP methods (GET, POST, PUT, DELETE, OPTIONS)
- Sets CORS headers for cross-origin requests
- Routes to Express API routes (/auth/login, /auth/google, /home, /games, etc.)
- WebSocket upgrades are NOT supported in Netlify Functions (this is a limitation)

### 5c. Backend-Only Features (limitations)
- ❌ WebSocket real-time features (catalogue updates, room events)
- ❌ Game content WebSocket communication
- ✅ REST API endpoints work (auth, home, games, browse, detail, upload, etc.)

### 5d. For Full WebSocket Support
You'll need to host the Express server separately (Render, Railway, VPS, etc.) or use Netlify's preview deployments with a custom backend.

**Alternative**: Deploy the Express server to Render.com (free tier) and update the `publicOrigin` in `.env` to point to the Render URL.

## Step 6: Custom Domain (Optional)
1. In Netlify, go to Domain settings
2. Add your custom domain (e.g., `games.cartelplay.studio`)
3. Update DNS records as Netlify instructs
4. Add the custom domain to Firebase Authorized domains

## Troubleshooting

### Common Issues

1. **"Google sign-in could not be verified"**
   - ✅ Go to Firebase Console → Authentication → Sign-in method
   - ✅ Enable Google provider
   - ✅ Add netlify.app domain to Authorized domains
   - ✅ Add `/__/auth/handler` to Authorized redirect URIs

2. **CSP errors in console**
   - ✅ The netlify.toml includes the correct CSP
   - ✅ Ensure `apis.google.com` is in the connect-src directive
   - ✅ Production builds include the full CSP; dev has none

3. **Blank page or missing styles**
   - ✅ Verify `npm run build` completed successfully
   - ✅ Check that `web/dist/index.html` exists
   - ✅ Check Netlify deployment logs for build errors

4. **404 on refresh (client-side routing)**
   - ✅ The netlify.toml has SPA redirects configured
   - ✅ Ensure the `_redirects` line says `from "/*" to "/index.html" status 200 force true`

5. **Console mode not working**
   - ✅ This is a known limitation - WebSockets don't work in Netlify Functions
   - ✅ Console mode works on local setup (`npm run dev -w server`)
   - ✅ For Netlify, skip console mode or host backend separately

### File Structure After Deployment
```
your-netlify-site/
  index.html          ← Served from web/dist/
  assets/             ← Static assets (CSS, JS)
  .netlify/           ← Netlify metadata
  functions/          ← Serverless functions
    index.mjs         ← Express API (auto-deployed)
```

## Deployment Checklist
- [ ] Code pushed to GitHub
- [ ] netlify.toml created (done)
- [ ] server/dist/functions/index.mjs created (done)
- [ ] Firebase Google provider enabled
- [ ] Netlify environment variables set
- [ ] Google redirect URI configured in Firebase
- [ ] First deploy triggered
- [ ] Test Google Sign-In
- [ ] Test manual login
- [ ] Test navigation between modes
- [ ] Verify no CSP console errors
- [ ] (Optional) Add custom domain
- [ ] (Optional) Set up separate backend host for WebSockets

## Need Help?
- Netlify Docs: https://docs.netlify.com/
- Firebase Auth Docs: https://firebase.google.com/docs/auth
- This project's COMPLETION_REPORT.md has full details of all changes
