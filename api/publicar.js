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

const PARTES = new Set([
  "Part", "SpawnLocation", "WedgePart", "CornerWedgePart",
  "TrussPart", "Seat", "VehicleSeat", "MeshPart"
]);

const MATERIAIS = {
  Plastic: 256, SmoothPlastic: 272, Neon: 288, Wood: 512, WoodPlanks: 528,
  Marble: 784, Basalt: 788, Slate: 800, CrackedLava: 804, Concrete: 816,
  Limestone: 820, Granite: 832, Pavement: 836, Brick: 848, Pebble: 864,
  Cobblestone: 880, Rock: 896, Sandstone: 912, CorrodedMetal: 1040,
  DiamondPlate: 1056, Foil: 1072, Metal: 1088, Grass: 1280, LeafyGrass: 1284,
  Sand: 1296, Fabric: 1312, Snow: 1328, Mud: 1344, Ground: 1360, Asphalt: 1376,
  Salt: 1392, Ice: 1536, Glacier: 1552, Glass: 1568, ForceField: 1584,
  Cardboard: 2304, Carpet: 2305, CeramicTiles: 2306, ClayRoofTiles: 2307,
  RoofShingles: 2308, Leather: 2309, Plaster: 2310, Rubber: 2311
};
const FORMATOS = { Ball: 0, Block: 1, Cylinder: 2, Wedge: 3, CornerWedge: 4 };
const FACES = { Right: 0, Top: 1, Back: 2, Left: 3, Bottom: 4, Front: 5 };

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
// LEITURA DOS DADOS (à prova de erro)
// ============================================================
const getClassName = (o) => String(o?.ClassName || o?.className || o?.Classe || o?.classe || "");
const getName = (o) => o?.Name || o?.name || o?.Nome || o?.nome || "";
const getChildren = (o) => {
  if (!o || typeof o !== "object") return [];
  if (Array.isArray(o.Children)) return o.Children;
  if (Array.isArray(o.Filhos)) return o.Filhos;
  if (Array.isArray(o.children)) return o.children;
  return [];
};

const getProp = (o, ...nomes) => {
  try {
    if (!o || typeof o !== "object") return undefined;
    const props = o.Props || o.Propriedades || o.props || o.properties || {};
    for (const n of nomes) {
      let v = o[n];
      if (v === undefined && props && typeof props === "object") v = props[n];
      if (v === undefined || v === null) continue;
      if (typeof v === "object" && v.Tipo !== undefined) {
        if (v.Tipo === "EnumItem") return v.Name || v.Valor;
        if (v.Tipo === "Color3") return { R: v.R ?? 0, G: v.G ?? 0, B: v.B ?? 0 };
        if (v.Tipo === "Vector3") return { X: v.X ?? 0, Y: v.Y ?? 0, Z: v.Z ?? 0 };
        if (v.Tipo === "Vector2") return { X: v.X ?? 0, Y: v.Y ?? 0 };
        if (v.Tipo === "CFrame") return v.Componentes || [0,0,0,1,0,0,0,1,0,0,0,1];
        return v.Valor;
      }
      return v;
    }
    return undefined;
  } catch (e) {
    return undefined;
  }
};

// ============================================================
// FORMATAÇÃO XML
// ============================================================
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

const enumVal = (v, tabela, def) => {
  if (v === null || v === undefined || v === "") return def;
  if (Object.values(tabela).includes(Number(v))) return Number(v);
  const nome = String(v).split(".").pop();
  return Object.hasOwn(tabela, nome) ? tabela[nome] : def;
};

const tripla = (v, chaves, def) => {
  if (!v || typeof v !== "object") return def;
  return def.map((d, i) => num(v[chaves[i]] ?? v[chaves[i].toLowerCase()] ?? v[i], d));
};

const rgb = (v, def) => {
  const c = tripla(v, "RGB", def);
  return c.some((x) => x > 1) ? c.map((x) => x / 255) : c;
};

const color3uint8 = (v) => {
  const [r, g, b] = rgb(v, [0.64, 0.64, 0.64]).map((x) => Math.max(0, Math.min(255, Math.round(x * 255))));
  return ((0xff << 24) | (r << 16) | (g << 8) | b) >>> 0;
};

const color3 = (nome, v) => {
  const [r, g, b] = rgb(v, [1, 1, 1]);
  return `<Color3 name="${nome}"><R>${r}</R><G>${g}</G><B>${b}</B></Color3>`;
};

const vector3 = (nome, [x, y, z]) => `<Vector3 name="${nome}"><X>${x}</X><Y>${y}</Y><Z>${z}</Z></Vector3>`;

const cframe = (cf, pos) => {
  let c = Array.isArray(cf) ? cf : cf?.Componentes;
  if (!Array.isArray(c) || c.length < 12) {
    c = [...tripla(cf || pos, "XYZ", [0, 0, 0]), 1, 0, 0, 0, 1, 0, 0, 0, 1];
  }
  const tags = ["X", "Y", "Z", "R00", "R01", "R02", "R10", "R11", "R12", "R20", "R21", "R22"];
  const padrao = [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1];
  return `<CoordinateFrame name="CFrame">${tags.map((t, i) => `<${t}>${num(c[i], padrao[i])}</${t}>`).join("")}</CoordinateFrame>`;
};

const content = (nome, v) => {
  let s = String(v ?? "");
  if (/^\d+$/.test(s)) s = `rbxassetid://${s}`;
  return `<Content name="${nome}">${s ? `<url>${esc(s)}</url>` : "<null></null>"}</Content>`;
};

// ============================================================
// MONTA O ARQUIVO .rbxlx (com try/catch em tudo)
// ============================================================
function montarXml(mapData) {
  let refId = 0;
  const ignorados = {};
  const erros = [];
  
  const item = (classe, props, filhos = "") =>
    `<Item class="${classe}" referent="RBX${refId++}"><Properties>${props}</Properties>${filhos}</Item>`;

  const serializar = (obj) => {
    try {
      if (!obj || typeof obj !== "object" || Array.isArray(obj)) return "";
      const classe = getClassName(obj);
      if (!/^[A-Za-z][A-Za-z0-9]*$/.test(classe)) return "";
      if (IGNORAR.has(classe)) {
        ignorados[classe] = (ignorados[classe] || 0) + 1;
        return "";
      }

      const bool = (n, def) => `<bool name="${n}">${String(getProp(obj, n) ?? def) === "true"}</bool>`;
      const float = (n, def) => `<float name="${n}">${num(getProp(obj, n), def)}</float>`;
      let p = `<string name="Name">${esc(getName(obj) || classe)}</string>`;

      if (PARTES.has(classe)) {
        const size = tripla(getProp(obj, "Size"), "XYZ", [4, 1, 2]).map((n) => Math.min(Math.max(n, 0.05), 2048));
        p += bool("Anchored", true) + bool("CanCollide", true) + bool("CastShadow", true);
        p += float("Transparency", 0) + float("Reflectance", 0);
        p += `<token name="Material">${enumVal(getProp(obj, "Material"), MATERIAIS, 272)}</token>`;
        for (const f of ["Top", "Bottom", "Front", "Back", "Left", "Right"]) p += `<token name="${f}Surface">0</token>`;
        p += vector3("size", size) + cframe(getProp(obj, "CFrame"), getProp(obj, "Position"));
        p += `<Color3uint8 name="Color3uint8">${color3uint8(getProp(obj, "Color"))}</Color3uint8>`;
        if (classe === "Part") p += `<token name="shape">${enumVal(getProp(obj, "Shape"), FORMATOS, 1)}</token>`;
        if (classe === "SpawnLocation") {
          p += bool("Enabled", true) + `<int name="Duration">${Math.round(num(getProp(obj, "Duration"), 0))}</int>`;
        }
        if (classe === "MeshPart") {
          p += content("MeshId", getProp(obj, "MeshId")) + content("TextureID", getProp(obj, "TextureID", "TextureId"));
        }
      } else if (classe === "Script" || classe === "LocalScript" || classe === "ModuleScript") {
        p += `<ProtectedString name="Source">${esc(getProp(obj, "Source"))}</ProtectedString>`;
        if (classe !== "ModuleScript") p += bool("Disabled", false);
      } else if (classe === "Decal" || classe === "Texture") {
        p += content("Texture", getProp(obj, "Texture"));
        p += `<token name="Face">${enumVal(getProp(obj, "Face"), FACES, 5)}</token>` + float("Transparency", 0);
      } else if (classe === "SpecialMesh") {
        p += content("MeshId", getProp(obj, "MeshId")) + content("TextureId", getProp(obj, "TextureId"));
        p += vector3("Scale", tripla(getProp(obj, "Scale"), "XYZ", [1, 1, 1]));
      } else if (classe === "PointLight" || classe === "SpotLight" || classe === "SurfaceLight") {
        p += float("Brightness", 1) + float("Range", 16) + color3("Color", getProp(obj, "Color")) + bool("Enabled", true);
      } else if (classe === "Sky") {
        for (const t of ["SkyboxBk", "SkyboxDn", "SkyboxFt", "SkyboxLf", "SkyboxRt", "SkyboxUp", "SunTextureId", "MoonTextureId"]) {
          if (getProp(obj, t)) p += content(t, getProp(obj, t));
        }
        p += bool("CelestialBodiesShown", true) + `<int name="StarCount">${Math.round(num(getProp(obj, "StarCount"), 3000))}</int>`;
        p += float("SunAngularSize", 21) + float("MoonAngularSize", 11);
      } else if (classe === "Atmosphere") {
        p += float("Density", 0.3) + float("Haze", 1.5) + float("Glare", 0.2) + float("Offset", 0.25);
        p += color3("Color", getProp(obj, "Color")) + color3("Decay", getProp(obj, "Decay"));
      } else if (["BloomEffect", "ColorCorrectionEffect", "SunRaysEffect", "DepthOfFieldEffect"].includes(classe)) {
        p += bool("Enabled", true);
        for (const n of ["Intensity", "Size", "Threshold"]) {
          if (getProp(obj, n) !== undefined) p += float(n, 0);
        }
      } else if (classe === "UICorner") {
        const raio = getProp(obj, "CornerRadius");
        p += `<UDim name="CornerRadius"><S>${num(raio?.Scale)}</S><O>${Math.round(num(raio?.Offset ?? raio))}</O></UDim>`;
      } else if (classe === "UIStroke") {
        const cor = getProp(obj, "Color");
        if (cor) p += color3("Color", cor);
        p += float("Thickness", 1) + float("Transparency", 0);
      }

      const children = getChildren(obj);
      const filhosXml = children.map(serializar).filter(Boolean).join("");
      return item(classe, p, filhosXml);
    } catch (e) {
      erros.push(`${getClassName(obj)}: ${e.message}`);
      return "";
    }
  };

  // distribuir serviços
  const conteudo = Object.fromEntries(SERVICOS.map((s) => [s, []]));
  const distribuir = (no, destino) => {
    try {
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
    } catch (e) {
      erros.push(`distribuir: ${e.message}`);
    }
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

  // Se Workspace vazio, adiciona Baseplate
  if (!contagem.Workspace) {
    blocos.Workspace = serializar({
      ClassName: "Part", Name: "Baseplate", Size: [512, 20, 512], CFrame: [0, -10, 0], Material: "Concrete"
    });
    contagem.Workspace = 1;
  }

  const xml = `<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">
<Meta name="ExplicitAutoJoints">true</Meta>
<External>null</External>
<External>nil</External>
${SERVICOS.map((s) => item(s, `<string name="Name">${s}</string>`, blocos[s])).join("\n")}
</roblox>`;

  return { xml, contagem, ignorados, total, erros };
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
// HANDLER (com try/catch em tudo)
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
    } catch (e) {
      return res.status(400).json({ sucesso: false, erro: `JSON inválido: ${e.message}` });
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
    let resultado;
    try {
      resultado = montarXml(teste ? [{ ClassName: "Part", Name: "Baseplate", Size: [64, 1, 64] }] : mapData);
    } catch (e) {
      console.error("Erro montarXml:", e);
      return res.status(500).json({
        sucesso: false,
        erro: `Erro ao montar XML: ${e.message}`,
        stack: e.stack?.split("\n").slice(0, 5),
        _chaves: Object.keys(mapData || {}).slice(0, 20)
      });
    }

    const { xml, contagem, ignorados, total, erros } = resultado;

    if (!total) {
      return res.status(400).json({
        sucesso: false,
        erro: "Nenhum objeto reconhecido no mapa.",
        _chaves: Object.keys(mapData || {}).slice(0, 30),
        ignorados, erros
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
      ignorados,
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
