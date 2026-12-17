// PM2: mantiene la tienda encendida y la reinicia si se cae o si el servidor se reinicia.
// UNA sola instancia (modo fork): la base de datos es un archivo y no se puede compartir entre procesos.
module.exports = {
  apps: [
    {
      name: "dussets",
      cwd: __dirname + "/..",
      script: "node_modules/next/dist/bin/next",
      // Solo escucha en la propia máquina: desde internet se entra únicamente por Caddy (HTTPS).
      args: "start -H 127.0.0.1 -p 3000",
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      max_memory_restart: "1500M",
      env: { NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1" },
      time: true,
    },
  ],
};
