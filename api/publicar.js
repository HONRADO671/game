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

const DICAS = {
  400: "Arquivo ou IDs recusados pela Roblox.",
  401: "API key errada/expirada, ou a key bloqueia o IP do Vercel (libere 0.0.0.0/0).",
  403: "Falta permissão na key: universe > publish e universe-places > write, com este jogo selecionado. Crie a key na sua conta, não no grupo.",
  404: "placeId ou universeId errado.",
  409: "Conflito: o place não é desse universe ou a conta bateu um limite de publicação.",
  429: "Muitas publicações seguidas. Espere 1 minuto.",
  500: "Erro interno da Roblox. Se repetir sempre, envie teste:true para isolar o problema."
};

// ============================================================
// LEITURA DOS DADOS (aceita PT e EN)
// ============================================================
const getClassName = (o) => String(o?.ClassName || o?.className || o?.Classe || o?.classe || "");
const getName = (o) => o?.Name || o?.name || o?.Nome || o?.nome || "";
const getChildren = (o) => [o?.Children, o?.Filhos, o?.children].find(Array.isArray) || [];
const lerProps = (o) => {
  const p = o?.Props || o?.Propriedades || o?.props || o?.properties;
  if (p && typeof p === "object") return p;
  const fora = ["ClassName","className","Classe","classe","Name","name","Nome","nome","Children","children","Filhos"];
  const res = {};
  for (const [k, v] of Object.entries(o || {})) {
    if (!fora.includes(k)) res[k] = v;
  }
  return res;
};

const esc = (s) =>
  s === null || s === undefined ? "" : String(s)
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F\uFFFE\uFFFF]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&apos;");

const num = (v, def = 0) => {
  if (v === null || v === undefined || v === "") return def;
  const n = Number(v);
  return Number.isFinite(n) ? n : def;
};

// ============================================================
// CONVERSOR UNIVERSAL DE PROPRIEDADE -> XML
// (aceita qualquer Tipo do API-Dump, sem lista fixa de nomes)
// ============================================================
const formatValue = (nome, v) => {
  if (v === null || v === undefined) return "";

  // se não é objeto com Tipo, tenta converter direto
  if (typeof v !== "object" || v.Tipo === undefined) {
    if (typeof v === "boolean") return `<bool name="${nome}">${v}</bool>`;
    if (typeof v === "string") return `<string name="${nome}">${esc(v)}</string>`;
    if (typeof v === "number") return `<float name="${nome}">${num(v)}</float>`;
    return "";
  }

  const t = v.Tipo;
  const nomeXml = nome === "Size" ? "size" : (nome === "Shape" ? "shape" : nome);

  // Tipos primitivos
  if (t === "boolean") return `<bool name="${nomeXml}">${v.Valor === true}</bool>`;
  if (t === "string") return `<string name="${nomeXml}">${esc(v.Valor)}</string>`;
  if (t === "number") return `<float name="${nomeXml}">${num(v.Valor)}</float>`;

  // Enums (token)
  if (t === "EnumItem") {
    if (v.Valor !== undefined) return `<token name="${nomeXml}">${num(v.Valor)}</token>`;
    if (v.Name) {
      // se só veio o nome, tenta buscar o valor pelo EnumType
      return ""; // não dá pra descobrir o valor só pelo nome sem o EnumType
    }
    return "";
  }

  // Vetores
  if (t === "Vector2") {
    return `<Vector2 name="${nomeXml}"><X>${num(v.X)}</X><Y>${num(v.Y)}</Y></Vector2>`;
  }
  if (t === "Vector3") {
    return `<Vector3 name="${nomeXml}"><X>${num(v.X)}</X><Y>${num(v.Y)}</Y><Z>${num(v.Z)}</Z></Vector3>`;
  }

  // Cores
  if (t === "Color3") {
    return `<Color3 name="${nomeXml}"><R>${num(v.R)}</R><G>${num(v.G)}</G><B>${num(v.B)}</B></Color3>`;
  }
  if (t === "BrickColor") {
    return `<int name="${nomeXml}">${num(v.Number, 194)}</int>`;
  }

  // CFrame
  if (t === "CFrame") {
    let c = v.Componentes;
    if (!Array.isArray(c) || c.length < 12) {
      c = [0,0,0, 1,0,0, 0,1,0, 0,0,1];
    }
    const tags = ["X","Y","Z","R00","R01","R02","R10","R11","R12","R20","R21","R22"];
    const padrao = [0,0,0,1,0,0,0,1,0,0,0,1];
    return `<CoordinateFrame name="${nomeXml}">${tags.map((tag,i) => `<${tag}>${num(c[i], padrao[i])}</${tag}>`).join("")}</CoordinateFrame>`;
  }

  // UDim / UDim2
  if (t === "UDim") {
    return `<UDim name="${nomeXml}"><S>${num(v.Scale)}</S><O>${Math.round(num(v.Offset))}</O></UDim>`;
  }
  if (t === "UDim2") {
    return `<UDim2 name="${nomeXml}"><XS>${num(v.XScale)}</XS><XO>${Math.round(num(v.XOffset))}</XO><YS>${num(v.YScale)}</YS><YO>${Math.round(num(v.YOffset))}</YO></UDim2>`;
  }

  // NumberRange / Sequences
  if (t === "NumberRange") {
    return `<NumberRange name="${nomeXml}"><Min>${num(v.Min)}</Min><Max>${num(v.Max)}</Max></NumberRange>`;
  }
  if (t === "NumberSequence") {
    const kps = (v.Keypoints || []).map(k => `<Keypoint><Time>${num(k.Time)}</Time><Value>${num(k.Value)}</Value></Keypoint>`).join("");
    return `<NumberSequence name="${nomeXml}">${kps}</NumberSequence>`;
  }
  if (t === "ColorSequence") {
    const kps = (v.Keypoints || []).map(k => `<Keypoint><Time>${num(k.Time)}</Time><Color><R>${num(k.R)}</R><G>${num(k.G)}</G><B>${num(k.B)}</B></Color></Keypoint>`).join("");
    return `<ColorSequence name="${nomeXml}">${kps}</ColorSequence>`;
  }

  // Font
  if (t === "Font") {
    return `<Font name="${nomeXml}"><Family>${esc(v.Family)}</Family><Weight>${num(v.Weight)}</Weight><Style>${num(v.Style)}</Style></Font>`;
  }

  // Rect
  if (t === "Rect") {
    return `<Rect2D name="${nomeXml}"><min><X>${num(v.MinX)}</X><Y>${num(v.MinY)}</Y></min><max><X>${num(v.MaxX)}</X><Y>${num(v.MaxY)}</Y></max></Rect2D>`;
  }

  // Conteúdo (Content, Texture, MeshId, etc)
  if (t === "Content" || t === "ContentId") {
    let s = String(v.Valor || v.Value || "");
    if (/^\d+$/.test(s)) s = `rbxassetid://${s}`;
    return `<Content name="${nomeXml}">${s ? `<url>${esc(s)}</url>` : "<null></null>"}</Content>`;
  }

  return "";
};

// ============================================================
// MONTAGEM DO XML
// ============================================================
function montarXml(mapData) {
  let refId = 0;
  const erros = [];
  const ignorados = {};
  const naoConvertidas = {};
  
  const item = (classe, props, filhos = "") =>
    `<Item class="${classe}" referent="RBX${refId++}"><Properties>${props}</Properties>${filhos}</Item>`;

  const converterProps = (classe, props) => {
    let xml = "";
    for (const [nome, valor] of Object.entries(props || {})) {
      if (nome === "ClassName" || nome === "Name" || nome === "Parent" || nome === "Classe" || nome === "Nome") continue;
      try {
        const x = formatValue(nome, valor);
        if (x) xml += x;
        else naoConvertidas[`${classe}.${nome}`] = true;
      } catch (e) {
        erros.push(`${classe}.${nome}: ${e.message}`);
      }
    }
    return xml;
  };

  const serializar = (obj) => {
    try {
      if (!obj || typeof obj !== "object" || Array.isArray(obj)) return "";
      const classe = getClassName(obj);
      if (!/^[A-Za-z][A-Za-z0-9]*$/.test(classe)) return "";
      if (IGNORAR.has(classe)) {
        ignorados[classe] = (ignorados[classe] || 0) + 1;
        return "";
      }

      let p = `<string name="Name">${esc(getName(obj) || classe)}</string>`;
      p += converterProps(classe, lerProps(obj));

      const filhosXml = getChildren(obj).map(serializar).filter(Boolean).join("");
      return item(classe, p, filhosXml);
    } catch (e) {
      erros.push(`${getClassName(obj)}: ${e.message}`);
      return "";
    }
  };

  const conteudo = Object.fromEntries(SERVICOS.map((s) => [s, []]));
  const propsServico = {};
  
  const distribuir = (no, destino) => {
    if (Array.isArray(no)) return no.forEach((n) => distribuir(n, destino));
    if (!no || typeof no !== "object") return;
    const classe = getClassName(no);
    const servico = SERVICOS.includes(classe) ? classe
      : !classe && SERVICOS.includes(getName(no)) ? getName(no) : null;
    if (servico) {
      propsServico[servico] = lerProps(no);
      return distribuir(getChildren(no), servico);
    }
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
  const total = Object.values(contagem).reduce((a, b) => a + b, 0);

  // Fallback: se Workspace vazio, adiciona Baseplate + Spawn padrão
  if (!contagem.Workspace) {
    blocos.Workspace += serializar({
      ClassName: "Part", Name: "Baseplate",
      Props: {
        Anchored: { Tipo: "boolean", Valor: true },
        Size: { Tipo: "Vector3", X: 512, Y: 20, Z: 512 },
        CFrame: { Tipo: "CFrame", Componentes: [0,-10,0,1,0,0,0,1,0,0,0,1] },
        Material: { Tipo: "EnumItem", Valor: 816 },
        Color: { Tipo: "Color3", R: 0.39, G: 0.39, B: 0.39 }
      }
    });
    blocos.Workspace += serializar({
      ClassName: "SpawnLocation", Name: "SpawnLocation",
      Props: {
        Anchored: { Tipo: "boolean", Valor: true },
        Size: { Tipo: "Vector3", X: 12, Y: 1, Z: 12 },
        CFrame: { Tipo: "CFrame", Componentes: [0,5,0,1,0,0,0,1,0,0,0,1] },
        Material: { Tipo: "EnumItem", Valor: 816 },
        Color: { Tipo: "Color3", R: 0.64, G: 0.64, B: 0.64 }
      }
    });
    contagem.Workspace = 2;
  }

  const xml = `<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">
<Meta name="ExplicitAutoJoints">true</Meta>
<External>null</External>
<External>nil</External>
${SERVICOS.map((s) => {
  let props = `<string name="Name">${s}</string>`;
  if (propsServico[s]) props += converterProps(s, propsServico[s]);
  return item(s, props, blocos[s] || "");
}).join("\n")}
</roblox>`;

  return { xml, contagem, ignorados, total, erros, naoConvertidas: Object.keys(naoConvertidas) };
}

// ============================================================
// ENVIO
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
  if (op?.error) return { ok: false, aceito: true, status: 502, texto: `${op.error.code}: ${op.error.message}`, operationId };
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
  if (req.method !== "POST") return res.status(405).json({ sucesso: false, erro: "Método não permitido" });

  try {
    let raw, mapData;
    try {
      raw = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
      mapData = raw?.dadosMapa || raw?.mapData || raw?.Servicos || raw;
      if (typeof mapData === "string") mapData = JSON.parse(mapData);
    } catch { return res.status(400).json({ sucesso: false, erro: "JSON inválido." }); }
    if (!raw || typeof raw !== "object") return res.status(400).json({ sucesso: false, erro: "Body vazio." });

    const universeId = String(raw.universeId || raw.UniverseId || "").trim();
    const placeId = String(raw.placeId || raw.PlaceId || "").trim();
    const apiKey = String(raw.apiKey || raw.ApiKey || raw.apikey || req.headers?.["x-api-key"] || "").trim();
    if (!/^\d+$/.test(universeId) || !/^\d+$/.test(placeId) || !apiKey) {
      return res.status(400).json({ sucesso: false, erro: "IDs/API key obrigatórios." });
    }

    const teste = raw.teste === true;
    const { xml, contagem, ignorados, total, erros, naoConvertidas } = montarXml(
      teste ? [{ ClassName: "Part", Name: "Baseplate", Props: {} }] : mapData
    );

    if (!total) {
      return res.status(400).json({ sucesso: false, erro: "Nenhum objeto reconhecido no mapa.", _chaves: Object.keys(mapData || {}).slice(0, 30), ignorados });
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
      ignorados,
      naoConvertidas,
      erros,
      xmlBytes: arquivo.byteLength,
      erroAssets
    };

    if (!r.ok) {
      const semPermissao = statusAssets === 401 || statusAssets === 403;
      return res.status(502).json({ sucesso: false, erro: `Roblox recusou (HTTP ${r.status}): ${r.texto}`, dica: DICAS[semPermissao ? statusAssets : r.status], ...info, xmlPreview: xml.slice(0, 1500) });
    }

    return res.status(200).json({ sucesso: true, pendente: !!r.pendente, mensagem: r.pendente ? "Enviado; processando." : (teste ? "Teste salvo." : "Mapa publicado com sucesso!"), versao: r.versao, operationId: r.operationId, ...info });
  } catch (err) {
    return res.status(500).json({ sucesso: false, erro: `Erro no servidor: ${err.message}` });
  }
}
