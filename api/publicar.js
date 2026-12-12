export const config = { maxDuration: 60 };

// Banco (Upstash Redis ligado ao projeto no Vercel, aba Storage)
// Procura as variáveis do banco, seja qual for o prefixo que o Vercel usou
// (KV_, UPSTASH_REDIS_, STORAGE_ ...). O token somente leitura é ignorado.
const achar = (fim) => {
  const chave = Object.keys(process.env).find((k) => k.endsWith(fim) && process.env[k]);
  return chave ? process.env[chave] : undefined;
};
const urlDb = () => achar("_REST_API_URL") || achar("_REST_URL");
const tokenDb = () => achar("_REST_API_TOKEN") || achar("_REST_TOKEN");
const temBanco = () => Boolean(urlDb() && tokenDb());
const nomesVariaveis = () =>
  Object.keys(process.env).filter((k) => /KV|UPSTASH|REDIS|REST|STORAGE/i.test(k));

async function redis(comando) {
  const r = await fetch(urlDb(), {
    method: "POST",
    headers: { Authorization: `Bearer ${tokenDb()}`, "Content-Type": "application/json" },
    body: JSON.stringify(comando),
  });
  const j = await r.json();
  if (!r.ok || j.error) {
    throw new Error(j.error || `Banco respondeu HTTP ${r.status}`);
  }
  return j.result;
}

const contarItens = (lista) => {
  let total = 0;
  for (const o of lista || []) {
    total += 1 + contarItens(o.Filhos);
  }
  return total;
};

export default async function handler(req, res) {
  try {
    // ---------- GET: status ou entrega do mapa salvo ----------
    if (req.method === "GET") {
      const placeId = String(req.query.placeId || "");

      if (!placeId) {
        return res.status(200).json({
          status: "online",
          armazenamento: temBanco(),
          variaveisVistas: nomesVariaveis(),
        });
      }
      if (!/^\d+$/.test(placeId)) {
        return res.status(400).json({ status: "erro", erro: "placeId inválido" });
      }
      if (!temBanco()) {
        return res.status(500).json({ status: "erro_config", erro: "Banco não conectado ao projeto" });
      }

      const salvo = await redis(["GET", `mapa:${placeId}`]);
      if (!salvo) {
        return res.status(404).json({ status: "nao_encontrado", placeId });
      }
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      return res.status(200).send(salvo);
    }

    if (req.method !== "POST") {
      return res.status(405).json({ status: "erro", erro: "Use GET ou POST" });
    }

    // ---------- POST: recebe o mapa e salva ----------
    if (!temBanco()) {
      return res.status(500).json({
        status: "erro_config",
        erro: "Banco não conectado. No Vercel: projeto > Storage > Upstash Redis > Connect",
      });
    }

    const dados = typeof req.body === "string" ? JSON.parse(req.body) : req.body;

    if (!dados || typeof dados !== "object" || !dados.Servicos) {
      return res.status(400).json({ status: "erro", erro: "JSON do mapa inválido (faltou Servicos)" });
    }

    const placeId = String(dados.PlaceId || "");
    if (!/^\d+$/.test(placeId)) {
      return res.status(400).json({ status: "erro", erro: "Faltou PlaceId no mapa" });
    }

    // A API Key fica só aqui e não é salva
    delete dados.ApiKey;

    let itens = 0;
    for (const nome of Object.keys(dados.Servicos)) {
      itens += contarItens(dados.Servicos[nome] && dados.Servicos[nome].Filhos);
    }

    const texto = JSON.stringify(dados);
    if (texto.length > 1000000) {
      return res.status(413).json({ status: "erro", erro: "Mapa grande demais (limite ~1 MB)" });
    }

    await redis(["SET", `mapa:${placeId}`, texto]);

    return res.status(200).json({
      status: "publicado",
      nome: dados.Nome || "sem-nome",
      placeId,
      itens,
      tamanho: texto.length,
    });
  } catch (e) {
    return res.status(500).json({ status: "erro_500", detalhes: String(e) });
  }
}
