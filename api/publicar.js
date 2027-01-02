export const config = { maxDuration: 60 };

const ROBLOX = "https://apis.roblox.com";
const BASE_URL = "https://raw.githubusercontent.com/rojo-rbx/rbx-dom/master/rbx_dom_lua/src/database.json";
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

const SERVICOS = [
  "Workspace", "Lighting", "ReplicatedFirst", "ReplicatedStorage",
  "ServerScriptService", "ServerStorage", "StarterGui", "StarterPack",
  "StarterPlayer", "SoundService", "Teams"
];

const IGNORAR = new Set([
  "Terrain", "Camera", "TouchTransmitter", "Player", "PlayerGui", "Backpack",
  "PlayerScripts", "UnionOperation", "NegateOperation", "IntersectOperation",
  "PartOperation", "EditableImage", "EditableMesh", "WrapLayer", "WrapTarget"
]);

const limpar = (s) => String(s ?? "").replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F\uFFFE\uFFFF]/g, "");
const esc = (s) => limpar(s)
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&apos;");

const ESPECIAIS = { INF: Infinity, "-INF": -Infinity, NAN: NaN };
const lerNum = (v) => {
  if (typeof v === "number") return v;
  if (typeof v !== "string" || v.trim() === "") return undefined;
  if (Object.hasOwn(ESPECIAIS, v)) return ESPECIAIS[v];
  const n = Number(v);
  return Number.isNaN(n) ? undefined : n;
};
const fx = (n) => (Number.isFinite(n) ? String(n) : n > 0 ? "INF" : n < 0 ? "-INF" : "NAN");

const getClassName = (o) => String(o?.ClassName || o?.className || o?.Classe || o?.classe || "");
const getName = (o) => o?.Name || o?.name || o?.Nome || o?.nome || "";
const getChildren = (o) => {
  if (!o || typeof o !== "object") return [];
  return [o.Children, o.Filhos, o.children].find(Array.isArray) || [];
};
const lerProps = (o) => {
  if (!o || typeof o !== "object") return {};
  const p = o.Props || o.Propriedades || o.props || o.properties;
  if (p && typeof p === "object") return Array.isArray(p) ? {} : p;
  const fora = ["ClassName","className","Classe","classe","Name","name","Nome","nome","Children","children","Filhos","Id","Atributos","Tags"];
  return Object.fromEntries(Object.entries(o).filter(([k]) => !fora.includes(k)));
};

let basePromise = null;
function carregarBase() {
  basePromise ||= fetch(BASE_URL)
    .then(async (r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const b = await r.json();
      if (!b?.Classes) throw new Error("formato inesperado");
      return b;
    })
    .catch((e) => { basePromise = null; throw e; });
  return basePromise;
}

function acharProp(base, classe, nome) {
  for (let c = classe; c; c = base.Classes[c]?.Superclass) {
    const props = base.Classes[c]?.Properties;
    if (props && Object.hasOwn(props, nome)) return props[nome];
  }
  return null;
}

function ehA(base, classe, pai) {
  for (let c = classe; c; c = base.Classes[c]?.Superclass) if (c === pai) return true;
  return false;
}

function resolver(base, classe, nome) {
  let p = acharProp(base, classe, nome);
  if (!p) return undefined;
  const apelido = !!p.Kind?.Alias;
  if (apelido) p = acharProp(base, classe, p.Kind.Alias.AliasFor);
  const s = p?.Kind?.Canonical?.Serialization;
  if (!s || s === "DoesNotSerialize") return null;
  if (s.SerializesAs) {
    const nomeXml = s.SerializesAs;
    return { apelido, nomeXml, tipo: acharProp(base, classe, nomeXml)?.DataType ?? p.DataType };
  }
  return { apelido, nomeXml: p.Name, tipo: p.DataType, migraPara: s.Migrate?.To };
}

function valorEnum(base, nomeEnum, v) {
  if (typeof v === "number") return v;
  if (typeof v !== "string") return undefined;
  if (/^\d+$/.test(v)) return Number(v);
  const e = base.Enums?.[nomeEnum];
  return (e?.items ?? e?.Items)?.[v.split(".").pop()];
}

const campos = (o, tags, chaves = tags) => {
  const k = chaves.split(" ");
  const partes = tags.split(" ").map((t, i) => {
    let n = lerNum(o?.[k[i]]);
    if (n === undefined) return null;
    if (t === "O" || t === "XO" || t === "YO") n = Math.round(n);
    return `<${t}>${fx(n)}</${t}>`;
  });
  return partes.includes(null) ? null : partes.join("");
};

const cframe = (o) => {
  const c = o?.Componentes;
  if (!Array.isArray(c) || c.length < 12) return null;
  const tags = "X Y Z R00 R01 R02 R10 R11 R12 R20 R21 R22";
  return campos(Object.fromEntries(tags.split(" ").map((t, i) => [t, c[i]])), tags);
};

const lista = (nums) => (nums.some((n) => lerNum(n) === undefined) ? null : nums.map((n) => fx(lerNum(n))).join(" ") + " ");

function formatar(base, nome, tipo, v) {
  const o = v !== null && typeof v === "object" ? v : null;
  const bruto = o ? o.Valor ?? o.Value : v;
  const tag = (t, corpo) => (corpo === null || corpo === undefined ? null : `<${t} name="${nome}">${corpo}</${t}>`);

  if (tipo.Enum !== undefined) {
    return tag("token", valorEnum(base, tipo.Enum, o ? o.Valor ?? o.Value ?? o.Name ?? o.Nome : v));
  }

  switch (tipo.Value) {
    case "Bool":
      return typeof bruto === "boolean" ? tag("bool", bruto) : null;
    case "String":
      if (typeof bruto !== "string" && typeof bruto !== "number") return null;
      if (nome === "Source") return tag("ProtectedString", `<![CDATA[${limpar(bruto).replace(/]]>/g, "]]]]><![CDATA[>")}]]>`);
      return tag("string", esc(bruto));
    case "Int32":
    case "Int64": {
      const n = lerNum(bruto);
      return Number.isFinite(n) ? tag(tipo.Value === "Int32" ? "int" : "int64", Math.round(n)) : null;
    }
    case "Float32":
    case "Float64": {
      const n = lerNum(bruto);
      return n === undefined ? null : tag(tipo.Value === "Float32" ? "float" : "double", fx(n));
    }
    case "Content":
    case "ContentId": {
      if (typeof bruto !== "string") return null;
      const url = /^\d+$/.test(bruto) ? `rbxassetid://${bruto}` : bruto;
      const filho = nome.endsWith("Content") ? "uri" : "url";
      return tag("Content", url ? `<${filho}>${esc(url)}</${filho}>` : "<null></null>");
    }
    case "BinaryString":
      return typeof bruto === "string" ? tag("BinaryString", esc(bruto)) : null;
    case "Vector2": return tag("Vector2", campos(o, "X Y"));
    case "Vector2int16": return tag("Vector2int16", campos(o, "X Y"));
    case "Vector3": return tag("Vector3", campos(o, "X Y Z"));
    case "Vector3int16": return tag("Vector3int16", campos(o, "X Y Z"));
    case "CFrame": return tag("CoordinateFrame", cframe(o));
    case "OptionalCFrame": {
      const c = cframe(o);
      return c === null ? null : tag("OptionalCoordinateFrame", `<CFrame>${c}</CFrame>`);
    }
    case "Color3": return tag("Color3", campos(o, "R G B"));
    case "Color3uint8": {
      const rgb = ["R", "G", "B"].map((k) => lerNum(o?.[k]));
      if (!rgb.every(Number.isFinite)) return null;
      const [r, g, b] = rgb.map((n) => Math.round(Math.min(1, Math.max(0, n)) * 255));
      return tag("Color3uint8", ((0xff << 24) | (r << 16) | (g << 8) | b) >>> 0);
    }
    case "BrickColor": return tag("int", lerNum(o?.Number ?? bruto));
    case "UDim": return tag("UDim", campos(o, "S O", "Scale Offset"));
    case "UDim2": return tag("UDim2", campos(o, "XS XO YS YO", "XScale XOffset YScale YOffset"));
    case "NumberRange": return tag("NumberRange", o ? lista([o.Min, o.Max]) : null);
    case "NumberSequence":
      return tag("NumberSequence", o?.Keypoints ? lista(o.Keypoints.flatMap((k) => [k.Time, k.Value, k.Envelope ?? 0])) : null);
    case "ColorSequence":
      return tag("ColorSequence", o?.Keypoints ? lista(o.Keypoints.flatMap((k) => [k.Time, k.R, k.G, k.B, 0])) : null);
    case "Rect": {
      const min = campos(o, "X Y", "MinX MinY");
      const max = campos(o, "X Y", "MaxX MaxY");
      return min && max ? tag("Rect2D", `<min>${min}</min><max>${max}</max>`) : null;
    }
    case "Ray": {
      const origem = campos(o?.Origin, "X Y Z");
      const direcao = campos(o?.Direction, "X Y Z");
      return origem && direcao ? tag("Ray", `<origin>${origem}</origin><direction>${direcao}</direction>`) : null;
    }
    case "PhysicalProperties": {
      const c = campos(o, "Density Friction Elasticity FrictionWeight ElasticityWeight");
      const a = campos(o, "AcousticAbsorption") ?? "";
      return c === null ? null : tag("PhysicalProperties", `<CustomPhysics>true</CustomPhysics>${c}${a}`);
    }
    case "Font": {
      if (!o?.Family) return null;
      const pesos = base.Enums?.FontWeight?.items ?? base.Enums?.FontWeight?.Items;
      const peso = lerNum(o.Weight) ?? pesos?.[o.Weight] ?? 400;
      const estilo = Number(o.Style) === 1 || /italic/i.test(o.Style) ? "Italic" : "Normal";
      return tag("Font", `<Family><url>${esc(o.Family)}</url></Family><Weight>${peso}</Weight><Style>${estilo}</Style>`);
    }
    case "Faces": return lerNum(bruto) === undefined ? null : tag("Faces", `<faces>${lerNum(bruto)}</faces>`);
    case "Axes": return lerNum(bruto) === undefined ? null : tag("Axes", `<axes>${lerNum(bruto)}</axes>`);
    default: return null;
  }
}

function inferirTipo(v) {
  const simples = { boolean: "Bool", string: "String", number: "Float32" };
  if (typeof v !== "object") return { Value: simples[typeof v] };
  if (v?.Tipo === "EnumItem") return { Enum: v.Enum ?? "" };
  return v?.Tipo ? { Value: simples[v.Tipo] ?? v.Tipo } : null;
}

function codificarAtributos(atributos) {
  if (!atributos || typeof atributos !== "object" || Array.isArray(atributos)) return "";
  const buf = (tam, fn) => { const b = Buffer.alloc(tam); fn(b); return b; };
  const u8 = (x) => Buffer.from([x & 255]);
  const u16 = (x) => buf(2, (b) => b.writeUInt16LE(x));
  const u32 = (x) => buf(4, (b) => b.writeUInt32LE(x >>> 0));
  const i32 = (x) => buf(4, (b) => b.writeInt32LE(Math.round(lerNum(x) ?? 0)));
  const f32 = (x) => buf(4, (b) => b.writeFloatLE(lerNum(x) ?? 0));
  const f64 = (x) => buf(8, (b) => b.writeDoubleLE(lerNum(x) ?? 0));
  const str = (s) => { const b = Buffer.from(String(s ?? ""), "utf8"); return Buffer.concat([u32(b.length), b]); };

  const valor = (v) => {
    if (typeof v === "string") return [u8(0x02), str(v)];
    if (typeof v === "boolean") return [u8(0x03), u8(v ? 1 : 0)];
    if (typeof v === "number") return [u8(0x06), f64(v)];
    switch (v?.Tipo) {
      case "number": return [u8(0x06), f64(v.Valor)];
      case "UDim": return [u8(0x09), f32(v.Scale), i32(v.Offset)];
      case "UDim2": return [u8(0x0a), f32(v.XScale), i32(v.XOffset), f32(v.YScale), i32(v.YOffset)];
      case "BrickColor": return [u8(0x0e), u32(v.Number)];
      case "Color3": return [u8(0x0f), f32(v.R), f32(v.G), f32(v.B)];
      case "Vector2": return [u8(0x10), f32(v.X), f32(v.Y)];
      case "Vector3": return [u8(0x11), f32(v.X), f32(v.Y), f32(v.Z)];
      case "CFrame": return [u8(0x14), ...v.Componentes.slice(0, 3).map(f32), u8(0), ...v.Componentes.slice(3, 12).map(f32)];
      case "EnumItem": return [u8(0x15), str(v.Enum), u32(v.Valor)];
      case "NumberSequence": return [u8(0x17), u32(v.Keypoints.length), ...v.Keypoints.flatMap((k) => [f32(k.Envelope), f32(k.Time), f32(k.Value)])];
      case "ColorSequence": return [u8(0x19), u32(v.Keypoints.length), ...v.Keypoints.flatMap((k) => [f32(0), f32(k.Time), f32(k.R), f32(k.G), f32(k.B)])];
      case "NumberRange": return [u8(0x1b), f32(v.Min), f32(v.Max)];
      case "Rect": return [u8(0x1c), f32(v.MinX), f32(v.MinY), f32(v.MaxX), f32(v.MaxY)];
      case "Font": return [u8(0x21), u16(v.Weight), u8(v.Style), str(v.Family), str("")];
      default: return null;
    }
  };

  const partes = [];
  let total = 0;
  for (const [nome, v] of Object.entries(atributos)) {
    const corpo = valor(v);
    if (corpo) { partes.push(str(nome), ...corpo); total++; }
  }
  return total ? Buffer.concat([u32(total), ...partes]).toString("base64") : "";
}

function montarXml(base, mapData) {
  const erros = [];
  const avisos = [];
  const ignorados = {};
  const naoConvertidas = new Set();
  const conteudo = new Map(SERVICOS.map((s) => [s, []]));
  const nosServico = new Map();
  let reconhecidos = 0;

  // === CORREÇÃO PRINCIPAL: distribuir aceita array de serviços OU objeto ===
  const distribuir = (no, destino) => {
    if (Array.isArray(no)) return no.forEach((n) => distribuir(n, destino));
    if (!no || typeof no !== "object") return;
    const classe = getClassName(no);
    if (classe && SERVICOS.includes(classe)) {
      reconhecidos++;
      nosServico.set(classe, no);
      return distribuir(getChildren(no), classe);
    }
    if (!classe && SERVICOS.includes(getName(no))) {
      reconhecidos++;
      nosServico.set(getName(no), no);
      return distribuir(getChildren(no), getName(no));
    }
    if (classe) {
      reconhecidos++;
      return (conteudo.get(destino) ?? conteudo.set(destino, []).get(destino)).push(no);
    }
    for (const chave of Object.keys(no)) {
      const s = SERVICOS.find((x) => x.toLowerCase() === chave.toLowerCase());
      if (s) distribuir(no[chave], s);
    }
    distribuir(getChildren(no), destino);
  };
  distribuir(mapData, "Workspace");

  // Resto idêntico (fallback, referents, props, XML)
  const padrao = (ClassName, Name, x, y, z, altura, cor) => ({
    ClassName, Name,
    Props: {
      Anchored: true,
      Size: { Tipo: "Vector3", X: x, Y: y, Z: z },
      CFrame: { Tipo: "CFrame", Componentes: [0, altura, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1] },
      Material: { Tipo: "EnumItem", Valor: 816 },
      Color: { Tipo: "Color3", R: cor, G: cor, B: cor }
    }
  });
  const ws = conteudo.get("Workspace");
  const temSpawn = (nos) => nos.some((n) => getClassName(n) === "SpawnLocation" || temSpawn(getChildren(n)));
  if (!ws.length) ws.push(padrao("Part", "Baseplate", 512, 20, 512, -10, 0.39));
  if (!temSpawn(ws)) {
    ws.push(padrao("SpawnLocation", "SpawnLocation", 12, 1, 12, 5, 0.64));
    avisos.push("O mapa não tinha SpawnLocation, então criei um.");
  }

  let contador = 0;
  const referentes = new Map();
  const refServico = new Map();
  const porId = new Map();
  const marcarId = (no, ref) => { if (no?.Id !== undefined) porId.set(String(no.Id), ref); };
  for (const s of conteudo.keys()) {
    refServico.set(s, `RBX${contador++}`);
    marcarId(nosServico.get(s), refServico.get(s));
  }
  const registrar = (no) => {
    const classe = getClassName(no);
    if (IGNORAR.has(classe)) { ignorados[classe] = (ignorados[classe] || 0) + 1; return; }
    if (!/^[A-Za-z]\w*$/.test(classe)) return;
    referentes.set(no, `RBX${contador++}`);
    marcarId(no, referentes.get(no));
    getChildren(no).forEach(registrar);
  };
  conteudo.forEach((nos) => nos.forEach(registrar));

  const propriedades = (classe, originais) => {
    let props = originais;
    const pos = props.Position;
    if (!props.CFrame && pos?.X !== undefined && ehA(base, classe, "BasePart")) {
      props = { ...props, CFrame: { Tipo: "CFrame", Componentes: [pos.X, pos.Y, pos.Z, 1, 0, 0, 0, 1, 0, 0, 0, 1] } };
    }
    const entradas = Object.entries(props)
      .map(([nome, valor]) => ({ nome, valor, r: resolver(base, classe, nome) }))
      .sort((a, b) => Number(!!a.r?.apelido) - Number(!!b.r?.apelido));

    const usados = new Set(["Name"]);
    let xml = "";
    for (const { nome, valor, r } of entradas) {
      if (valor === null || valor === undefined || !/^\w+$/.test(nome)) continue;
      if (nome === "Name" || nome === "ClassName" || nome === "Parent") continue;
      if (nome === "Enabled" && "Disabled" in props) continue;

      if (nome === "BrickColor" && ehA(base, classe, "BasePart")) {
        const n = lerNum(valor.Number ?? valor.Valor ?? valor);
        if (!("Color" in props) && n !== undefined) xml += `<int name="BrickColor">${n}</int>`;
        continue;
      }
      if (r === null || (r?.migraPara && r.migraPara in props)) continue;

      const nomeXml = r?.nomeXml ?? nome;
      if (usados.has(nomeXml)) continue;
      try {
        let x = null;
        if (valor.Tipo === "Ref" || r?.tipo?.Value === "Ref") {
          const alvo = porId.get(String(valor.Id));
          if (!alvo) continue;
          x = `<Ref name="${nomeXml}">${alvo}</Ref>`;
        } else {
          const tipo = nomeXml === "Color3uint8" ? { Value: "Color3uint8" } : r?.tipo ?? inferirTipo(valor);
          if (tipo) x = formatar(base, nomeXml, tipo, valor);
        }
        if (x) { xml += x; usados.add(nomeXml); }
        else naoConvertidas.add(`${classe}.${nome}`);
      } catch (e) {
        erros.push(`${classe}.${nome}: ${e.message}`);
      }
    }
    return xml;
  };

  const extras = (no) => {
    let x = "";
    if (Array.isArray(no?.Tags) && no.Tags.length) {
      x += `<BinaryString name="Tags">${Buffer.from(no.Tags.join("\0")).toString("base64")}</BinaryString>`;
    }
    const attrs = codificarAtributos(no?.Atributos);
    if (attrs) x += `<BinaryString name="AttributesSerialize">${attrs}</BinaryString>`;
    return x;
  };

  let scriptsSemCodigo = 0;
  const serializar = (no) => {
    try {
      const ref = referentes.get(no);
      if (!ref) return "";
      const classe = getClassName(no);
      const props = lerProps(no);
      if (ehA(base, classe, "LuaSourceContainer") && !props.Source) scriptsSemCodigo++;
      const p = `<string name="Name">${esc(getName(no) || classe)}</string>${propriedades(classe, props)}${extras(no)}`;
      const filhos = getChildren(no).map(serializar).join("");
      return `<Item class="${classe}" referent="${ref}"><Properties>${p}</Properties>${filhos}</Item>`;
    } catch (e) {
      erros.push(`${getClassName(no)}: ${e.message}`);
      return "";
    }
  };

  const contagem = {};
  const blocos = [...conteudo].map(([s, nos]) => {
    const itens = nos.map(serializar).filter(Boolean);
    contagem[s] = itens.length;
    const no = nosServico.get(s);
    const p = `<string name="Name">${s}</string>${no ? propriedades(s, lerProps(no)) + extras(no) : ""}`;
    return `<Item class="${s}" referent="${refServico.get(s)}"><Properties>${p}</Properties>${itens.join("")}</Item>`;
  });

  if (scriptsSemCodigo) avisos.push(`${scriptsSemCodigo} script(s) foram sem código.`);
  const unions = ["UnionOperation", "NegateOperation", "IntersectOperation", "PartOperation"]
    .reduce((t, c) => t + (ignorados[c] || 0), 0);
  if (unions) avisos.push(`${unions} union(s) ficaram de fora.`);

  const xml = `<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">
<Meta name="ExplicitAutoJoints">true</Meta>
<External>null</External>
<External>nil</External>
${blocos.join("\n")}
</roblox>`;

  return { xml, contagem, ignorados, erros, avisos, naoConvertidas: [...naoConvertidas], reconhecidos };
}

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
    } catch (e) {
      return res.status(400).json({ sucesso: false, erro: `JSON inválido: ${e.message}` });
    }
    if (!raw || typeof raw !== "object") {
      return res.status(400).json({ sucesso: false, erro: "Body vazio." });
    }

    const universeId = String(raw.universeId || raw.UniverseId || "").trim();
    const placeId = String(raw.placeId || raw.PlaceId || "").trim();
    const apiKey = String(raw.apiKey || raw.ApiKey || raw.apikey || req.headers?.["x-api-key"] || "").trim();
    if (!/^\d+$/.test(universeId) || !/^\d+$/.test(placeId) || !apiKey) {
      return res.status(400).json({ sucesso: false, erro: "IDs/API key obrigatórios." });
    }

    let base;
    try {
      base = await carregarBase();
    } catch (e) {
      return res.status(500).json({ sucesso: false, erro: `Não consegui baixar a base: ${e.message}` });
    }

    const teste = raw.teste === true;
    let resultado;
    try {
      resultado = montarXml(base, teste ? [] : mapData);
    } catch (e) {
      return res.status(500).json({
        sucesso: false,
        erro: `Erro no montarXml: ${e.message}`,
        stack: (e.stack || "").split("\n").slice(0, 6)
      });
    }

    const { xml, contagem, ignorados, erros, avisos, naoConvertidas, reconhecidos } = resultado;
    if (!teste && !reconhecidos) {
      return res.status(400).json({
        sucesso: false,
        erro: "Nenhum objeto reconhecido no mapa.",
        _tipoMapData: Array.isArray(mapData) ? "array" : typeof mapData,
        _chaves: Object.keys(mapData || {}).slice(0, 30),
        ignorados
      });
    }

    const arquivo = Buffer.from(xml, "utf-8");
    const dados = { universeId, placeId, apiKey, arquivo, publicar: !teste };

    let r = await publicarAssets(dados);
    let metodo = "assets";
    let erroAssets;
    if (!r.ok && !r.aceito) {
      erroAssets = `HTTP ${r.status}: ${r.texto}`;
      r = await publicarAntigo(dados);
      metodo = "antigo";
    }

    const info = {
      metodo, wsCount: contagem.Workspace, lightCount: contagem.Lighting,
      contagem, ignorados, naoConvertidas, erros, avisos,
      xmlBytes: arquivo.byteLength, erroAssets
    };

    if (!r.ok) {
      return res.status(502).json({
        sucesso: false,
        erro: `Roblox recusou (HTTP ${r.status}): ${r.texto}`,
        ...info,
        xmlPreview: xml.slice(0, 1500)
      });
    }

    return res.status(200).json({
      sucesso: true,
      pendente: !!r.pendente,
      mensagem: r.pendente ? "Enviado; processando." : (teste ? "Teste salvo." : "Mapa publicado com sucesso!"),
      versao: r.versao, operationId: r.operationId,
      ...info
    });
  } catch (err) {
    return res.status(500).json({
      sucesso: false,
      erro: `Erro no servidor: ${err.message}`,
      stack: (err.stack || "").split("\n").slice(0, 6)
    });
  }
}
