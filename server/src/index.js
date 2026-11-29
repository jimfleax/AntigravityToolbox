import { loadProjectEnv } from './config/env.js';
import { createApp } from './app.js';

loadProjectEnv();

const PORT = process.env.PORT || 3001;
const app = createApp();

app.listen(PORT, '127.0.0.1', () => {
  console.log(`Antigravity Toolbox server running at http://127.0.0.1:${PORT}`);
});
