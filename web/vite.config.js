import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

function serveStaticDir(routePrefix, dirPath) {
  return {
    name: `serve-${routePrefix.replace(/\W+/g, '')}`,
    configureServer(server) {
      server.middlewares.use(routePrefix, (req, res, next) => {
        const cleanUrl = (req.url || '/').split('?')[0];
        const filePath = path.join(dirPath, cleanUrl);
        if (!filePath.startsWith(dirPath) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
          return next();
        }
        if (filePath.endsWith('.json')) {
          res.setHeader('Content-Type', 'application/json');
        } else if (filePath.endsWith('.csv')) {
          res.setHeader('Content-Type', 'text/csv');
        }
        fs.createReadStream(filePath).pipe(res);
      });
    },
  };
}

export default defineConfig({
  plugins: [
    serveStaticDir('/simulation_data', path.resolve(__dirname, '..', 'simulation_data')),
  ],
  server: {
    port: 5173,
    open: false,
  },
});
