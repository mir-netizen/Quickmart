// Vercel entry point (feedback pilot). Vercel runs this file as a serverless function; every request is
// rewritten here by vercel.json. It reuses the compiled Express app from dist/ (built by `npm run build`).
// The normal long-running server is src/server.ts (production on AWS); it does not use this file.

// Vercel's Neon integration names the direct connection DATABASE_URL_UNPOOLED; the Prisma schema reads DIRECT_URL.
process.env.DIRECT_URL ??= process.env.DATABASE_URL_UNPOOLED;

const { createApp } = require('../dist/app.js');

module.exports = createApp({ serverless: true });
