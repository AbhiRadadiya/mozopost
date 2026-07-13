import fs from 'fs';
import path from 'path';

const mainTsPath = path.join(process.cwd(), 'apps/api/src/main.ts');
const mainCode = fs.readFileSync(mainTsPath, 'utf8');

const importRegex = /import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"]/g;
const useRegex = /app\.use\(['"]([^'"]+)['"],\s*([a-zA-Z0-9_]+)/g;

const imports: Record<string, string> = {};
let match;
while ((match = importRegex.exec(mainCode)) !== null) {
  const vars = match[1].split(',').map(s => s.trim());
  let file = match[2];
  if (file.startsWith('.')) {
    file = path.join('apps/api/src', file);
    if (!file.endsWith('.ts')) {
        if(fs.existsSync(file + '.ts')) file += '.ts';
        else if(fs.existsSync(file + '/index.ts')) file += '/index.ts';
    }
  }
  for (const v of vars) {
    const aliasMatch = v.match(/([a-zA-Z0-9_]+)\s+as\s+([a-zA-Z0-9_]+)/);
    if (aliasMatch) imports[aliasMatch[2]] = file;
    else imports[v] = file;
  }
}

const routes: { basePath: string; router: string; file: string }[] = [];
while ((match = useRegex.exec(mainCode)) !== null) {
  const basePath = match[1];
  const router = match[2];
  if (imports[router]) {
    routes.push({ basePath, router, file: imports[router] });
  }
}

for (const r of routes) {
  if (!fs.existsSync(r.file)) {
    console.log(`File not found: ${r.file}`);
    continue;
  }
  const routerCode = fs.readFileSync(r.file, 'utf8');
  const endpointRegex = new RegExp(`${r.router}\\.(get|post|put|patch|delete)\\(['"]([^'"]+)['"]`, 'g');
  let count = 0;
  while (endpointRegex.exec(routerCode) !== null) {
    count++;
  }
  console.log(`Router ${r.router} at ${r.file} has ${count} endpoints`);
}
