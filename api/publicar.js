// api/publicar.js
export const config = { maxDuration: 60 };

const ROBLOX = "https://apis.roblox.com";
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

const SERVICOS = [
  "Workspace", "Lighting", "ReplicatedFirst", "ReplicatedStorage", "ServerScriptService",
  "ServerStorage", "StarterGui", "StarterPack", "StarterPlayer", "SoundService", "Teams"
];

const IGNORAR = new Set([
  "Terrain", "Camera", "TouchTransmitter", "Player", "PlayerGui", "Backpack", "PlayerScripts",
  "UnionOperation", "NegateOperation", "IntersectOperation", "PartOperation",
  "SurfaceAppearance", "EditableImage", "EditableMesh", "WrapLayer", "WrapTarget"
]);

const getClassName = (o) => String(o?.ClassName || o?.className || o?.Classe || o?.classe || "");
const getName = (o) => o?.Name || o?.name || o?.Nome || o?.nome || "";
const getChildren = (o) => [o?.Children, o?.Filhos, o?.children].find(Array.isArray) || [];

const num = (v, def = 0) => {
  if (v === null || v === undefined || v === "") return def;
  const n = Number(v);
  return Number.isFinite(n) ? n : def;
};

const esc = (s) =>
  s === null || s === undefined ? "" : String(s)
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F\uFFFE\uFFFF]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&apos;");

// ============================================================
// CONVERSOR UNIVERSAL DE PROPRIEDADES
// ============================================================
const formatValue = (nome, v) => {
  if (!v || typeof v !== "object" || v.Tipo === undefined) return "";
  const t = v.Tipo;

  if (t === "boolean") return `<bool name="${nome}">${v.Valor === true}</bool>`;
  if (t === "string") return `<string name="${nome}">${esc(v.Valor)}</string>`;
  if (t === "number") return `<float name="${nome}">${num(v.Valor)}</float>`;
  if (t === "EnumItem") return `<token name="${nome}">${num(v.Valor)}</token>`;
  if (t === "Vector2") return `<Vector2 name="${nome}"><X>${num(v.X)}</X><Y>${num(v.Y)}</Y></Vector2>`;
  if (t === "Vector3") return `<Vector3 name="${nome}"><X>${num(v.X)}</X><Y>${num(v.Y)}</Y><Z>${num(v.Z)}</Z></Vector3>`;
  if (t === "Color3") return `<Color3 name="${nome}"><R>${num(v.R)}</R><G>${num(v.G)}</G><B>${num(v.B)}</B></Color3>`;
  if (t === "BrickColor") return `<int name="${nome}">${num(v.Number, 194)}</int>`;
  if (t === "CFrame") {
    const comps = v.Componentes || [0,0,0,1,0,0,0,1,0,0,0,1];
    const tags = ["X","Y","Z","R00","R01","R02","R10","R11","R12","R20","R21","R22"];
    return `<CoordinateFrame name="${nome}">${tags.map((tag,i) => `<${tag}>${num(comps[i])}</${tag}>`).join("")}</CoordinateFrame>`;
  }
  if (t === "UDim") return `<UDim name="${nome}"><S>${num(v.Scale)}</S><O>${num(v.Offset)}</O></UDim>`;
  if (t === "UDim2") return `<UDim2 name="${nome}"><XS>${num(v.XScale)}</XS><XO>${num(v.XOffset)}</XO><YS>${num(v.YScale)}</YS><YO>${num(v.YOffset)}</YO></UDim2>`;
  if (t === "NumberRange") return `<NumberRange name="${nome}"><Min>${num(v.Min)}</Min><Max>${num(v.Max)}</Max></NumberRange>`;
  if (t === "NumberSequence") {
    const kps = (v.Keypoints || []).map(k => `<Keypoint><Time>${num(k.Time)}</Time><Value>${num(k.Value)}</Value></Keypoint>`).join("");
    return `<NumberSequence name="${nome}">${kps}</NumberSequence>`;
  }
  if (t === "ColorSequence") {
    const kps = (v.Keypoints || []).map(k => `<Keypoint><Time>${num(k.Time)}</Time><Color><R>${num(k.R)}</R><G>${num(k.G)}</G><B>${num(k.B)}</B></Color></Keypoint>`).join("");
    return `<ColorSequence name="${nome}">${kps}</ColorSequence>`;
  }
  if (t === "Font") {
    return `<Font name="${nome}"><Family>${esc(v.Family)}</Family><Weight>${num(v.Weight)}</Weight><Style>${num(v.Style)}</Style></Font>`;
  }
  return "";
};

// ============================================================
// MONTAGEM DO XML
// ============================================================
function montarXml(mapData) {
  let refId = 0;
  const erros = [];
  const item = (classe, props, filhos = "") =>
    `<Item class="${classe}" referent="RBX${refId++}"><Properties>${props}</Properties>${filhos}</Item>`;

  const serializar = (obj) => {
    try {
      if (!obj || typeof obj !== "object" || Array.isArray(obj)) return "";
      const classe = getClassName(obj);
      if (!/^[A-Za-z][A-Za-z0-9]*$/.test(classe)) return "";
      if (IGNORAR.has(classe)) return "";

      let p = `<string name="Name">${esc(getName(obj) || classe)}</string>`;

      // Aplica TODAS as propriedades do objeto
      if (obj.Props && typeof obj.Props === "object") {
        for (const [nome, valor] of Object.entries(obj.Props)) {
          p += formatValue(nome, valor);
        }
      }

      const filhosXml = getChildren(obj).map(serializar).filter(Boolean).join("");
      return item(classe, p, filhosXml);
    } catch (e) {
      erros.push(`${getClassName(obj)}: ${e.message}`);
      return "";
    }
  };

  const conteudo = Object.fromEntries(SERVICOS.map((s) => [s, []]));
  const distribuir = (no, destino) => {
    if (Array.isArray(no)) return no.forEach((n) => distribuir(n, destino));
    if (!no || typeof no !== "object") return;
    const classe = getClassName(no);
    const servico = SERVICOS.includes(classe) ? classe
      : !classe && SERVICOS.includes(getName(no)) ? getName(no) : null;
    if (servico) return distribuir(getChildren(no), servico);
    if (classe) return conteudo[destino].push(no);
    for (const chave of Object.keys(no)) {
      const s = SERVICOS.find((x) => x.toLowerCase() === chave.toLowerCase());
      if (s) distribuir(no[chave], s);
    }
    distribuir(getChildren(no), destino);
  };
  distribuir(mapData, "Workspace");

  const blocos = {};
  const contagem = {};
  for (const s of SERVICOS) {
    const itens = conteudo[s].map(serializar).filter(Boolean);
    blocos[s] = itens.join("");
    contagem[s] = itens.length;
  }

  // Se Workspace vazio, adiciona Baseplate
  if (!contagem.Workspace) {
    blocos.Workspace = serializar({
      Classe: "Part", Nome: "Baseplate",
      Props: {
        Size: { Tipo: "Vector3", X: 512, Y: 20, Z: 512 },
        CFrame: { Tipo: "CFrame", Componentes: [0, -10, 0, 1,0,0,0,1,0,0,0,1] },
        Material: { Tipo: "EnumItem", Valor: 816 },
        Color: { Tipo: "Color3", R: 0.39, G: 0.39, B: 0.39 }
      }
    });
    contagem.Workspace = 1;
  }

  const xml = `<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">
<Meta name="ExplicitAutoJoints">true</Meta>
<External>null</External>
<External>nil</External>
${SERVICOS.map((s) => item(s, `<string name="Name">${s}</string>`, blocos[s])).join("\n")}
</roblox>`;

  return { xml, contagem, total: refId, erros };
}

// ============================================================
// ENVIO PARA A ROBLOX
// ============================================================
async function chamar(url, opcoes) {
  const r = await fetch(url, opcoes);
  const texto = await r.text();
  let json = null;
  try { json = JSON.parse(texto); } catch {}
  return { ok: r.ok, status: r.status, texto: texto.slice(0, 500), json };
}

async function comRepeticao(fazer) {
  let r;
  for (let i = 1; i <= 3; i++) {
    r = await fazer();
    if (![500, 502, 503, 504].includes(r.status) || i === 3) break;
    await esperar(1500 * i);
  }
  return r;
}

async function publicarAssets({ placeId, apiKey, arquivo, publicar }) {
  const envio = await comRepeticao(() => {
    const form = new FormData();
    form.append("request", `{"assetId":${placeId},"assetType":"Place","published":${publicar}}`);
    form.append("fileContent", new Blob([arquivo], { type: "application/xml" }), "place.rbxlx");
    return chamar(`${ROBLOX}/assets/v1/assets/${placeId}`, {
      method: "PATCH",
      headers: { "x-api-key": apiKey },
      body: form
    });
  });
  if (!envio.ok) return { ...envio, aceito: false };

  const operationId = String(envio.json?.path || envio.json?.operationId || "").split("/").pop();
  let op = envio.json;
  for (let i = 0; i < 12 && !op?.done && operationId; i++) {
    await esperar(1500);
    const r = await chamar(`${ROBLOX}/assets/v1/operations/${operationId}`, { headers: { "x-api-key": apiKey } });
    if (r.ok) op = r.json;
  }

  if (op?.error) {
    return { ok: false, aceito: true, status: 502, texto: `${op.error.code}: ${op.error.message}`, operationId };
  }
  return { ok: true, aceito: true, pendente: !op?.done, versao: op?.response?.revisionId, operationId };
}

async function publicarAntigo({ universeId, placeId, apiKey, arquivo, publicar }) {
  const tipo = publicar ? "Published" : "Saved";
  const r = await comRepeticao(() =>
    chamar(`${ROBLOX}/universes/v1/${universeId}/places/${placeId}/versions?versionType=${tipo}`, {
      method: "POST",
      headers: { "x-api-key": apiKey, "Content-Type": "application/xml" },
      body: arquivo
    })
  );
  return { ...r, versao: r.json?.versionNumber };
}

// ============================================================
// HANDLER
// ============================================================
export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-api-key");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") {
    return res.status(405).json({ sucesso: false, erro: "Método não permitido" });
  }

  try {
    let raw, mapData;
    try {
      raw = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
      mapData = raw?.dadosMapa || raw?.mapData || raw?.Servicos || raw;
      if (typeof mapData === "string") mapData = JSON.parse(mapData);
    } catch {
      return res.status(400).json({ sucesso: false, erro: "JSON inválido." });
    }
    if (!raw || typeof raw !== "object") {
      return res.status(400).json({ sucesso: false, erro: "Body vazio ou inválido." });
    }

    const universeId = String(raw.universeId || raw.UniverseId || "").trim();
    const placeId = String(raw.placeId || raw.PlaceId || "").trim();
    const apiKey = String(raw.apiKey || raw.ApiKey || raw.apikey || req.headers?.["x-api-key"] || "").trim();

    if (!/^\d+$/.test(universeId) || !/^\d+$/.test(placeId) || !apiKey) {
      return res.status(400).json({
        sucesso: false,
        erro: "universeId e placeId (só números) e apiKey são obrigatórios.",
        _chaves: Object.keys(raw)
      });
    }

    const teste = raw.teste === true;
    const { xml, contagem, total, erros } = montarXml(
      teste ? [{ ClassName: "Part", Name: "Baseplate", Size: [64, 1, 64] }] : mapData
    );

    if (!total) {
      return res.status(400).json({
        sucesso: false,
        erro: "Nenhum objeto reconhecido no mapa.",
        _chaves: Object.keys(mapData || {}).slice(0, 30),
        erros
      });
    }

    const arquivo = Buffer.from(xml, "utf-8");
    const dados = { universeId, placeId, apiKey, arquivo, publicar: !teste };

    let r = await publicarAssets(dados);
    let metodo = "assets";
    let erroAssets, statusAssets;
    if (!r.ok && !r.aceito) {
      statusAssets = r.status;
      erroAssets = `HTTP ${r.status}: ${r.texto}`;
      r = await publicarAntigo(dados);
      metodo = "antigo";
    }

    const info = {
      metodo,
      wsCount: contagem.Workspace,
      lightCount: contagem.Lighting,
      contagem,
      xmlBytes: arquivo.byteLength,
      erroAssets,
      erros: erros.length > 0 ? erros : undefined
    };

    if (!r.ok) {
      const semPermissao = statusAssets === 401 || statusAssets === 403;
      return res.status(502).json({
        sucesso: false,
        erro: `Roblox recusou (HTTP ${r.status}): ${r.texto}`,
        dica: DICAS[semPermissao ? statusAssets : r.status],
        ...info,
        xmlPreview: xml.slice(0, 1500)
      });
    }

    return res.status(200).json({
      sucesso: true,
      pendente: !!r.pendente,
      mensagem: r.pendente
        ? "Enviado; a Roblox ainda está processando."
        : teste ? "Teste salvo (não publicado)." : "Mapa publicado com sucesso no Roblox!",
      versao: r.versao,
      operationId: r.operationId,
      ...info
    });
  } catch (err) {
    console.error("Erro handler:", err);
    return res.status(500).json({
      sucesso: false,
      erro: `Erro no servidor: ${err.message}`,
      stack: err.stack?.split("\n").slice(0, 5)
    });
  }
}
