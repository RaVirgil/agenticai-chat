This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

### Installation & Development

This project uses **pnpm** as the package manager. First install dependencies:

```bash
pnpm install
```

Then run the development server:

```bash
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

### Troubleshooting

#### Build hangs or consumes all memory during `pnpm dev`

If the development server stays on "compiling" and eventually freezes macOS by consuming all memory:

1. **Clear cache and reinstall** (most common fix):

```bash
# Stop the dev server (Ctrl+C)
rm -rf node_modules .next .pnpm-store pnpm-lock.yaml
pnpm install
pnpm dev
```

2. **Remove problematic dependencies** (if issue persists):

```bash
pnpm remove sharp
pnpm dev
```

3. **Force complete reset**:

```bash
# Kill all node/pnpm processes
killall -9 node pnpm 2>/dev/null || true

# Clean all caches
rm -rf node_modules .next pnpm-lock.yaml .pnpm-store ~/Library/pnpm-store

# Reinstall
pnpm install --force
pnpm dev
```

4. **Monitor memory usage** (run in separate terminal):

```bash
while true; do ps aux | grep node; sleep 2; done
```

**Root cause**: Dependency cache corruption or memory leaks in build tools (commonly `sharp`).
**Prevention**: Keep `node_modules` and `.pnpm-store` clean during development.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
