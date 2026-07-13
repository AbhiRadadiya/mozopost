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

const routes: { basePath: string; router: string; file: string; endpoints: any[] }[] = [];
while ((match = useRegex.exec(mainCode)) !== null) {
  const basePath = match[1];
  const router = match[2];
  if (imports[router]) {
    routes.push({ basePath, router, file: imports[router], endpoints: [] });
  }
}

const folders: any = {
  "Seller": { name: "Seller", item: [] },
  "Admin": { name: "Admin", item: [] },
  "Master Admin": { name: "Master Admin", item: [] },
  "Shopify App APIs": { name: "Shopify App APIs", item: [] },
  "Webhooks": { name: "Webhooks", item: [] },
  "Other": { name: "Other", item: [] }
};
let totalEndpoints = 0;

function getMockBody(method: string, endpointPath: string): string | undefined {
    if (method === 'GET' || method === 'DELETE') return undefined;
    
    if (endpointPath.includes('/auth/register')) return JSON.stringify({ email: "test@example.com", password: "Password123!", firstName: "John", phone: "9876543210", businessName: "John Store" }, null, 2);
    if (endpointPath.includes('/auth/login')) return JSON.stringify({ email: "test@example.com", password: "Password123!" }, null, 2);
    if (endpointPath.includes('/shopify-app/orders') && method === 'POST') return JSON.stringify({ shopify_order_id: "SH12345", payment_mode: "prepaid", customer: { name: "Test User", phone: "9876543210" }, shipping_address: { address_line_1: "123 Street", city: "Surat", state: "Gujarat", postal_code: "394230" }, package: { weight: 0.5 } }, null, 2);
    if (endpointPath.includes('/shopify-app/orders/') && method === 'PUT') return JSON.stringify({ status: "cancelled", shipping_address: { city: "New City" } }, null, 2);
    if (endpointPath.includes('/shopify-app/shipments/') && method === 'PUT') return JSON.stringify({ status: "in_transit", location: "Hub", description: "Arrived" }, null, 2);
    if (endpointPath.includes('/orders') && method === 'POST' && !endpointPath.includes('shopify')) return JSON.stringify({ payment_mode: "prepaid", cod_amount: 0, declared_value: 1000, customer: { name: "Abhi", phone: "9876543210" }, shipping_address: { address_line_1: "123 MG Road", city: "Surat", state: "Gujarat", postal_code: "394230" }, package: { weight: 1 } }, null, 2);
    if (endpointPath.includes('/warehouses') && (method === 'POST' || method === 'PATCH')) return JSON.stringify({ name: "Primary WH", contact_phone: "9876543210", address_line1: "123 St", city: "Surat", state: "Gujarat", pincode: "394230", is_default: true }, null, 2);
    if (endpointPath.includes('/stores') && method === 'POST') return JSON.stringify({ platform: "shopify", storeName: "My Store", storeUrl: "https://store.myshopify.com", apiKey: "xyz" }, null, 2);
    if (endpointPath.includes('/wallet') && method === 'POST') return JSON.stringify({ amount: 1000, description: "Wallet recharge" }, null, 2);
    if (endpointPath.includes('/settings') && method === 'PATCH') return JSON.stringify({ business_name: "New Name", phone: "9999999999" }, null, 2);
    
    // Default generic body
    return JSON.stringify({}, null, 2);
}

for (const r of routes) {
  if (!fs.existsSync(r.file)) continue;
  const routerCode = fs.readFileSync(r.file, 'utf8');
  
  const endpointRegex = new RegExp(`${r.router}\\.(get|post|put|patch|delete)\\s*\\(\\s*['"]([^'"]+)['"]`, 'g');
  let eMatch;
  while ((eMatch = endpointRegex.exec(routerCode)) !== null) {
    const method = eMatch[1].toUpperCase();
    const endpointPath = eMatch[2];
    let fullPath = r.basePath + (endpointPath === '/' ? '' : endpointPath);
    fullPath = fullPath.replace(/\/+/g, '/');

    // Determine Group
    let group = "Seller";
    if (fullPath.startsWith('/api/v1/admin')) group = "Admin";
    else if (fullPath.startsWith('/api/v1/super-admin')) group = "Master Admin";
    else if (fullPath.startsWith('/api/v1/webhooks')) group = "Webhooks";
    else if (fullPath.startsWith('/api/v1/shopify-app')) group = "Shopify App APIs";
    else if (fullPath.startsWith('/api/v1/upload')) group = "Other";

    // Find or create sub-folder
    let subFolderName = r.basePath.split('/').pop() || r.basePath;
    let subFolder = folders[group].item.find((i: any) => i.name === subFolderName);
    if (!subFolder) {
      subFolder = { name: subFolderName, item: [] };
      folders[group].item.push(subFolder);
    }
    
    let pathArray = fullPath.split('/').filter(p => p);
    pathArray = pathArray.map(p => p.startsWith(':') ? `{{${p.substring(1)}}}` : p);
    let fullPathPostman = "/" + pathArray.join('/');

    // Handle the specific verify API query param
    let urlConfig: any = {
        raw: `{{base_url}}${fullPathPostman}`,
        host: ["{{base_url}}"],
        path: pathArray
    };
    if (fullPath === '/api/v1/shopify-app/verify' && method === 'GET') {
        urlConfig.raw += "?store_name={{store_name}}";
        urlConfig.query = [{ key: "store_name", value: "{{store_name}}" }];
    }

    const mockBodyRaw = getMockBody(method, fullPath);

    // Build headers dynamically
    const headers = [];
    
    // Auth header (Exclude for Webhooks and Shopify App APIs)
    if (group !== "Shopify App APIs" && group !== "Webhooks" && !fullPath.includes('/auth/register') && !fullPath.includes('/auth/login')) {
       headers.push({ key: "Authorization", value: "Bearer {{access_token}}", type: "text" });
    }

    // Content Type
    headers.push({ key: "Content-Type", value: "application/json", type: "text" });

    // Store Token (ONLY for Shopify App APIs)
    if (group === "Shopify App APIs") {
        headers.push({ key: "X-Mozopost-Store-Token", value: "{{store_token}}", type: "text" });
    }

    subFolder.item.push({
      name: `[${method}] ${fullPathPostman}`,
      request: {
        method: method,
        header: headers,
        body: mockBodyRaw ? {
            mode: "raw",
            raw: mockBodyRaw
        } : undefined,
        url: urlConfig
      },
      response: []
    });
    totalEndpoints++;
  }
}

// Clean up empty groups
const finalFolders = Object.values(folders).filter((f: any) => f.item.length > 0);

const collection = {
  info: {
    name: "Mozopost Full API Collection - Ngrok",
    description: "Generated postman collection containing all backend APIs from Mozopost, grouped by module, with helpful mock bodies.",
    schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json"
  },
  item: finalFolders,
  variable: [
    { key: "base_url", value: "http://localhost:3001" },
    { key: "access_token", value: "" },
    { key: "store_token", value: "" },
    { key: "store_name", value: "My Shopify Store" }
  ]
};

fs.writeFileSync('Mozopost_Full_API_Collection.postman_collection.json', JSON.stringify(collection, null, 2));
console.log(`Successfully generated Postman collection (no auth for Shopify APIs) with mock bodies for ${totalEndpoints} endpoints.`);
