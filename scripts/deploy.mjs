// Deploys the built game (dist/) to Vercel production as a static site: npm run deploy.
// Needs `npx vercel login` once. The project is skyline-stack in the developer's personal Vercel scope; dist/ is uploaded as it is, no build on Vercel.
import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

execSync('npm run build', { stdio: 'inherit' });
const cfg = JSON.parse(readFileSync('vercel.json', 'utf8'));   // the same headers as a git-connected deploy would use
writeFileSync('dist/vercel.json', JSON.stringify({ framework: null, buildCommand: '', installCommand: '', outputDirectory: '.', headers: cfg.headers }, null, 2));
writeFileSync('dist/.vercelignore', '.env*\n.vercel\n');
mkdirSync('dist/.vercel', { recursive: true });
writeFileSync('dist/.vercel/project.json', JSON.stringify({ projectId: 'prj_oS9ocGGNOFcEHtPEOd7C2GmEaLzg', orgId: 'team_arnvuXPUYnyh5kGDZumPnW5G', projectName: 'skyline-stack' }));
execSync('npx --yes vercel deploy --prod --yes', { cwd: 'dist', stdio: 'inherit' });
console.log('live: https://skyline-stack-mocha.vercel.app');
