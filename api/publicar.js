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

  // SEM fallback fixo: só adiciona Baseplate/Spawn se o mapa NÃO tiver nenhum
  const ws = conteudo.get("Workspace");
  const temSpawn = (nos) => nos.some((n) => getClassName(n) === "SpawnLocation" || temSpawn(getChildren(n)));
  const temBaseplate = ws.some((n) => getName(n).toLowerCase() === "baseplate");
  if (!ws.length) {
    ws.push({
      ClassName: "Part", Name: "Baseplate",
      Props: {
        Anchored: true,
        Size: { Tipo: "Vector3", X: 512, Y: 20, Z: 512 },
        CFrame: { Tipo: "CFrame", Componentes: [0, -10, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1] },
        Material: { Tipo: "EnumItem", Valor: 816 },
        Color: { Tipo: "Color3", R: 0.39, G: 0.39, B: 0.39 }
      }
    });
  }
  if (!temSpawn(ws)) {
    ws.push({
      ClassName: "SpawnLocation", Name: "SpawnLocation",
      Props: {
        Anchored: true, CanCollide: true,
        Size: { Tipo: "Vector3", X: 12, Y: 1, Z: 12 },
        CFrame: { Tipo: "CFrame", Componentes: [0, 5, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1] },
        Material: { Tipo: "EnumItem", Valor: 816 },
        Color: { Tipo: "Color3", R: 0.64, G: 0.64, B: 0.64 }
      }
    });
    avisos.push("O mapa não tinha SpawnLocation, então criei um.");
  }

  // Contador e referents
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
        if (valor.Tipo === "
