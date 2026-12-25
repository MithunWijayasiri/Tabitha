import http from "node:http";
import type { AddressInfo } from "node:net";

/** Local web pages to save and restore: `url("Alpha")` is a page titled "Alpha". */
export async function startServer() {
  const server = http.createServer((req, res) => {
    const name = (req.url ?? "").replace(/[^\w-]/g, "");

    res.setHeader("content-type", "text/html");
    res.end(`<!doctype html><title>${name}</title><h1>${name}</h1>`);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

  const { port } = server.address() as AddressInfo;

  return {
    url: (name: string) => `http://127.0.0.1:${port}/${name}`,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}

export type Server = Awaited<ReturnType<typeof startServer>>;
