// api/publicar.js
export const config = { maxDuration: 60 };

const ROBLOX = "https://apis.roblox.com";
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

const SERVICOS = [
  "Workspace", "Lighting", "ReplicatedFirst", "ReplicatedStorage", "ServerScriptService",
  "ServerStorage", "StarterGui", "StarterPack", "StarterPlayer", "SoundService", "Teams"
];

// Objetos de runtime, ou que a API de publicação da Roblox não atualiza (ex.: Union)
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
// LEITURA DOS DADOS
// ============================================================
const getClassName = (o) => String(o?.ClassName || o?.className || o?.Classe || o?.classe || "");
const getName = (o) => o?.Name || o?.name || o?.Nome || o?.nome || "";
const getChildren = (o) => [o?.Children, o?.Filhos, o?.children].find(Array.isArray) || [];

const getProp = (o, ...nomes) => {
  const props = o.Props || o.Propriedades || o.props || o.properties;
  for (const n of nomes) {
    let v = o[n];
    if (v === undefined && props) v = props[n];
    if (v === undefined) continue;
    if (v && typeof v === "object" && v.Tipo !== undefined) {
      if (v.Tipo === "EnumItem") return v.Name || v.Valor;
      if (v.Tipo === "Color3") return { R: v.R, G: v.G, B: v.B };
      if (v.Tipo === "Vector3") return { X: v.X, Y: v.Y, Z: v.Z };
      if (v.Tipo === "CFrame") return v.Componentes;
      return v.Valor;
    }
    return v;
  }
  return undefined;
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

// aceita número, "Neon" ou "Enum.Material.Neon"
const enumVal = (v, tabela, def) => {
  if (v === null || v === undefined || v === "") return def;
  if (Object.values(tabela).includes(Number(v))) return Number(v);
  const nome = String(v).split(".").pop();
  return Object.hasOwn(tabela, nome) ? tabela[nome] : def;
};

// lê [a,b,c], {X,Y,Z} ou {R,G,B}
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

const cframeDe = (pos) => [...tripla(pos, "XYZ", [0, 0, 0]), 1, 0, 0, 0, 1, 0, 0, 0, 1];

const content = (nome, v) => {
  let s = String(v ?? "");
  if (/^\d+$/.test(s)) s = `rbxassetid://${s}`;
  return `<Content name="${nome}">${s ? `<url>${esc(s)}</url>` : "<null></null>"}</Content>`;
};


// ============================================================
// CONVERSOR GERAL: qualquer propriedade -> XML
// ============================================================
const INTS = new Set(["ZIndex","LayoutOrder","BorderSizePixel","DisplayOrder","MaxVisibleGraphemes",
  "MaxTextSize","MinTextSize","FillDirectionMaxCells","StarCount","Duration"]);
const CONTEUDO = new Set(["Texture","Image","HoverImage","PressedImage","SoundId","MeshId","TextureID",
  "TextureId","AnimationId","SkyboxBk","SkyboxDn","SkyboxFt","SkyboxLf","SkyboxRt","SkyboxUp",
  "SunTextureId","MoonTextureId","ShirtTemplate","PantsTemplate","Graphic"]);
// nomes que mudam no arquivo
const RENOMEAR = {
  Fire: { Size: "size_xml", Heat: "heat_xml" },
  Smoke: { Size: "size_xml", Opacity: "opacity_xml", RiseVelocity: "riseVelocity_xml" }
};

const lerProps = (o) => {
  const p = o.Props || o.Propriedades || o.props || o.properties;
  if (p && typeof p === "object") return p;
  const fora = ["ClassName","className","Classe","classe","Name","name","Nome","nome",
    "Children","children","Filhos","Id"];
  return Object.fromEntries(Object.entries(o).filter(([k]) => !fora.includes(k)));
};

const hora = (h) => {
  const s = Math.round((((h % 24) + 24) % 24) * 3600) % 86400;
  return [s / 3600, (s % 3600) / 60, s % 60].map((n) => String(Math.floor(n)).padStart(2, "0")).join(":");
};

// devolve o XML da propriedade, ou null se não souber converter
function propXml(classe, chave, v, refs) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(chave) || v === null || v === undefined) return null;
  const parte = PARTES.has(classe);
  if (parte && ["Position","Orientation","Rotation","BrickColor"].includes(chave)) return "";
  if (chave === "ClockTime") return `<string name="TimeOfDay">${hora(num(v))}</string>`;
  const nome = RENOMEAR[classe]?.[chave] || (parte && chave === "Size" ? "size" : chave === "Shape" ? "shape" : chave);
  const t = typeof v === "object" ? v.Tipo : undefined;
  const tag = (tipo, corpo) => `<${tipo} name="${nome}">${corpo}</${tipo}>`;
  const n = (x, d = 0) => num(x, d);

  if (parte && chave === "Size") {
    return vector3("size", tripla(v, "XYZ", [4, 1, 2]).map((x) => Math.min(Math.max(x, 0.001), 2048)));
  }
  if (chave === "Source") return tag("ProtectedString", esc(v.Valor ?? v));
  if (parte && chave === "Color") return `<Color3uint8 name="Color3uint8">${color3uint8(v)}</Color3uint8>`;
  if (chave === "CFrame" || t === "CFrame") return cframe(v).replace('name="CFrame"', `name="${nome}"`);
  const TABELA = { Material: MATERIAIS, Shape: FORMATOS, Face: FACES }[chave];
  if (TABELA) {
    const bruto = typeof v === "object" ? v.Value ?? v.Valor ?? v.Name : v;
    const e = enumVal(typeof v === "object" && v.Name ? v.Name : bruto, TABELA, null);
    return e === null ? null : tag("token", e);
  }
  switch (t) {
    case "EnumItem": {
      const e = v.Value ?? v.Valor;
      return Number.isFinite(Number(e)) && e !== "" ? tag("token", Number(e)) : null;
    }
    case "Color3": return color3(nome, v);
    case "Vector3": return vector3(nome, tripla(v, "XYZ", [0, 0, 0]));
    case "Vector2": return tag("Vector2", `<X>${n(v.X)}</X><Y>${n(v.Y)}</Y>`);
    case "UDim": return tag("UDim", `<S>${n(v.S)}</S><O>${Math.round(n(v.O))}</O>`);
    case "UDim2": return tag("UDim2", `<XS>${n(v.XS)}</XS><XO>${Math.round(n(v.XO))}</XO><YS>${n(v.YS)}</YS><YO>${Math.round(n(v.YO))}</YO>`);
    case "BrickColor": return tag("int", Math.round(n(v.Valor)));
    case "NumberRange": return tag("NumberRange", `${n(v.Min)} ${n(v.Max)} `);
    case "NumberSequence": return tag("NumberSequence", v.Pontos.map((p) => `${n(p[0])} ${n(p[1])} ${n(p[2])} `).join(""));
    case "ColorSequence": return tag("ColorSequence", v.Pontos.map((p) => `${n(p[0])} ${n(p[1])} ${n(p[2])} ${n(p[3])} 0 `).join(""));
    case "Rect": return tag("Rect2D", `<min><X>${n(v.MinX)}</X><Y>${n(v.MinY)}</Y></min><max><X>${n(v.MaxX)}</X><Y>${n(v.MaxY)}</Y></max>`);
    case "Font": return tag("Font", `<Family><url>${esc(v.Familia)}</url></Family><Weight>${n(v.Peso, 400)}</Weight><Style>${v.Estilo === "Italic" ? "Italic" : "Normal"}</Style>`);
    case "Ref": return tag("Ref", refs.get(String(v.Id)) || "null");
    case "Conteudo": return content(nome, v.Valor);
    case "int": case "int64": return tag(t, Math.round(n(v.Valor)));
    case "double": return tag(t, n(v.Valor));
  }
  if (t !== undefined) v = v.Valor;
  if (CONTEUDO.has(chave)) return content(nome, v);
  if (typeof v === "boolean") return tag("bool", v);
  if (typeof v === "string") return tag("string", esc(v));
  if (typeof v === "number" && Number.isFinite(v)) {
    if (chave === "Value" && classe === "IntValue") return tag("int64", Math.round(v));
    if (chave === "Value" && classe === "NumberValue") return tag("double", v);
    return INTS.has(chave) ? tag("int", Math.round(v)) : tag("float", v);
  }
  return null;
}

// ============================================================
// MONTA O ARQUIVO .rbxlx
// ============================================================
function montarXml(mapData) {
  let refId = 0;
  const ignorados = {};
  const naoConvertidas = {};
  const erros = [];
  const refs = new Map(); // Id enviado -> referent
  const item = (classe, props, filhos = "", ref = `RBX${refId++}`) =>
    `<Item class="${classe}" referent="${ref}"><Properties>${props}</Properties>${filhos}</Item>`;

  const mapearIds = (no) => {
    if (!no || typeof no !== "object") return;
    if (no.Id !== undefined && getClassName(no)) refs.set(String(no.Id), `RBX${refId++}`);
    Object.values(no).forEach(mapearIds);
  };
  mapearIds(mapData);

  const converter = (classe, props) => {
    let xml = "";
    for (const [chave, v] of Object.entries(props)) {
      if (chave === "Name") continue;
      let x = null;
      try { x = propXml(classe, chave, v, refs); } catch (e) { erros.push(`${classe}.${chave}: ${e.message}`); }
      if (x === null) naoConvertidas[`${classe}.${chave}`] = true;
      else xml += x;
    }
    return xml;
  };

  const serializar = (obj) => {
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return "";
    const classe = getClassName(obj);
    if (!/^[A-Za-z][A-Za-z0-9]*$/.test(classe)) return "";
    if (IGNORAR.has(classe)) {
      ignorados[classe] = (ignorados[classe] || 0) + 1;
      return "";
    }
    const props = { ...lerProps(obj) };
    if (PARTES.has(classe)) {
      // valores que o Roblox precisa mesmo se não vierem
      props.Anchored ??= true;
      props.Size ??= [4, 1, 2];
      props.CFrame ??= cframeDe(props.Position);
    }
    const p = `<string name="Name">${esc(getName(obj) || classe)}</string>` + converter(classe, props);
    return item(classe, p, getChildren(obj).map(serializar).join(""), refs.get(String(obj.Id)));
  };

  // separa cada objeto no seu serviço (Workspace, Lighting, ServerScriptService...)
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

  if (!contagem.Workspace) {
    blocos.Workspace = serializar({
      ClassName: "Part", Name: "Baseplate", Size: [512, 20, 512], CFrame: [0, -10, 0], Material: "Concrete"
    });
  }

  const xml = `<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">
<Meta name="ExplicitAutoJoints">true</Meta>
<External>null</External>
<External>nil</External>
${SERVICOS.map((s) => item(s, `<string name="Name">${s}</string>` + converter(s, propsServico[s] || {}), blocos[s])).join("\n")}
</roblox>`;

  return { xml, contagem, ignorados, total, erros, naoConvertidas: Object.keys(naoConvertidas) };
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

// repete só quando a falha é do lado da Roblox
async function comRepeticao(fazer) {
  let r;
  for (let i = 1; i <= 3; i++) {
    r = await fazer();
    if (![500, 502, 503, 504].includes(r.status) || i === 3) break;
    await esperar(1500 * i);
  }
  return r;
}

// API atual da documentação (Assets API): diz o motivo quando falha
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

// API antiga, usada só se a nova recusar o envio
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

    // teste:true SALVA (sem publicar) um mapa só com uma base. Use num place de teste.
    const teste = raw.teste === true;
    const { xml, contagem, ignorados, total, erros, naoConvertidas } = montarXml(
      teste ? [{ ClassName: "Part", Name: "Baseplate", Size: [64, 1, 64] }] : mapData
    );

    if (!total) {
      return res.status(400).json({
        sucesso: false,
        erro: "Nenhum objeto reconhecido no mapa. Não publiquei, para não apagar o seu place.",
        _chaves: Object.keys(mapData || {}).slice(0, 30),
        ignorados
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
      naoConvertidas,
      erros,
      xmlBytes: arquivo.byteLength,
      erroAssets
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
        ? "Enviado; a Roblox ainda está processando. Confira o histórico de versões."
        : teste ? "Teste salvo (não publicado)." : "Mapa publicado com sucesso no Roblox!",
      versao: r.versao,
      operationId: r.operationId,
      ...info
    });
  } catch (err) {
    return res.status(500).json({ sucesso: false, erro: `Erro no servidor: ${err.message}` });
  }
}
