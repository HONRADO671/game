// api/publicar.js

export const config = {
  maxDuration: 60,
  api: {
    bodyParser: {
      sizeLimit: "10mb",
    },
  },
};

const CLASSES_BASEPARTS = new Set([
  "Part", "WedgePart", "CornerWedgePart", "TrussPart",
  "SpawnLocation", "MeshPart", "Seat", "VehicleSeat"
]);

const CLASSES_SCRIPT = new Set(["Script", "LocalScript", "ModuleScript"]);

const CLASSES_BLOQUEADAS = new Set([
  "Terrain", "Camera", "Player", "Players",
  "UnionOperation", "PartOperation", "NegateOperation", "IntersectOperation",
  "SelectionBox", "SelectionSphere", "Handles", "ArcHandles",
]);

const ESPECIAIS_STARTER_PLAYER = {
  StarterPlayerScripts: "StarterPlayerScripts",
  StarterCharacterScripts: "StarterCharacterScripts",
};

const SERVICOS_EXTRAS = [
  "ReplicatedFirst", "ReplicatedStorage", "ServerScriptService",
  "ServerStorage", "StarterGui", "StarterPack", "StarterPlayer", "Teams",
];

const MAPA_MATERIAIS = {
  Plastic: 256, SmoothPlastic: 272, Neon: 288, Wood: 512, WoodPlanks: 528,
  Marble: 784, Slate: 800, Concrete: 816, Granite: 832, Brick: 848,
  Pebble: 864, Cobblestone: 880, Rock: 896, Sand: 1296, Fabric: 1312,
  Glass: 1568, ForceField: 1584, Metal: 1040, DiamondPlate: 1056, Foil: 1072,
  Ice: 1536, Asphalt: 1328, Mud: 1344, Basalt: 1360, Ground: 1376,
  CrackedLava: 1392, Glacier: 1408, Snow: 1424, Salt: 1440, Limestone: 1456,
  Pavement: 1472, LeafyGrass: 1280
};

const MAPA_SHAPES = {
  Ball: 0, Sphere: 0,
  Block: 1, Cube: 1,
  Cylinder: 2,
  Wedge: 3,
  CornerWedge: 4
};

const INTS = new Set(["BorderSizePixel", "ZIndex", "TextSize", "LightEmission", "StarCount", "BrickColor", "LayoutOrder", "TeamColor"]);
const DOUBLES = new Set(["TimePosition", "PlaybackRange"]);
const TOKENS = new Set([
  "Material", "Shape", "shape", "formFactorRaw", "FormFactor",
  "BackSurface", "BottomSurface", "FrontSurface", "LeftSurface", "RightSurface", "TopSurface",
  "Font", "TextXAlignment", "TextYAlignment", "ScaleType", "CameraType", "Technology"
]);
const CONTENT = new Set([
  "MeshId", "TextureID", "SoundId", "Image", "Texture", "CursorIcon",
  "SkyboxBk", "SkyboxDn", "SkyboxFt", "SkyboxLf", "SkyboxRt", "SkyboxUp",
  "SunTextureId", "MoonTextureId", "LinkedSource"
]);

// Filtro seguro: NUNCA bloqueia Baseplate nem Spawn
const ehDoStudio = (obj) => {
  const nome = String(obj.Nome || obj.Name || obj.name || "");
  const classe = String(obj.Classe || obj.ClassName || obj.classe || "");
  const nomeMinusculo = nome.toLowerCase();

  // Se for Baseplate ou Spawn, NUNCA ignorar!
  if (
    classe === "SpawnLocation" ||
    nomeMinusculo.includes("spawn") ||
    nomeMinusculo.includes("baseplate")
  ) {
    return false;
  }

  const props = obj.Propriedades || obj.Properties || obj.properties || {};
  return (
    !!props["@StudioFusionIgnore"] ||
    nome === "FlyFocus" ||
    nome === "FlyCameraFocus" ||
    nome === "StudioFusionCoreGUI"
  );
};

const CONTROLES = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g;
const esc = (s) =>
  String(s ?? "")
    .replace(CONTROLES, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

const cdata = (s) => String(s ?? "").replace(CONTROLES, "").replace(/]]>/g, "]]]]><![CDATA[>");
const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const c255 = (v) => Math.round(Math.max(0, Math.min(1, v ?? 0)) * 255);
const packColor = (r, g, b) => ((255 << 24) | (c255(r) << 16) | (c255(g) << 8) | c255(b)) >>> 0;

const cframeXml = (nome, c) =>
  `<CoordinateFrame name="${nome}"><X>${n(c[0])}</X><Y>${n(c[1])}</Y><Z>${n(c[2])}</Z>` +
  `<R00>${n(c[3])}</R00><R01>${n(c[4])}</R01><R02>${n(c[5])}</R02>` +
  `<R10>${n(c[6])}</R10><R11>${n(c[7])}</R11><R12>${n(c[8])}</R12>` +
  `<R20>${n(c[9])}</R20><R21>${n(c[10])}</R21><R22>${n(c[11])}</R22></CoordinateFrame>`;

function extrairVector3(v) {
  if (!v) return null;
  if (Array.isArray(v) && v.length >= 3) return [n(v[0]), n(v[1]), n(v[2])];
  if (typeof v === "object") {
    const x = v.X ?? v.x;
    const y = v.Y ?? v.y;
    const z = v.Z ?? v.z;
    if (x !== undefined && y !== undefined && z !== undefined) return [n(x), n(y), n(z)];
  }
  return null;
}

function extrairColor3(v) {
  if (!v) return null;
  if (Array.isArray(v) && v.length >= 3) return [n(v[0]), n(v[1]), n(v[2])];
  if (typeof v === "object") {
    const r = v.R ?? v.r;
    const g = v.G ?? v.g;
    const b = v.B ?? v.b;
    if (r !== undefined && g !== undefined && b !== undefined) return [n(r), n(g), n(b)];
  }
  return null;
}

function extrairCFrame(v) {
  if (!v) return null;
  if (Array.isArray(v) && v.length === 12) return v.map(n);
  if (typeof v === "object") {
    const comps = v.Componentes || v.componentes || v.Components || v.components;
    if (Array.isArray(comps) && comps.length === 12) return comps.map(n);
    if (v.R00 !== undefined || v.r00 !== undefined) {
      return [
        v.X ?? v.x ?? 0, v.Y ?? v.y ?? 0, v.Z ?? v.z ?? 0,
        v.R00 ?? v.r00 ?? 1, v.R01 ?? v.r01 ?? 0, v.R02 ?? v.r02 ?? 0,
        v.R10 ?? v.r10 ?? 0, v.R11 ?? v.r11 ?? 1, v.R12 ?? v.r12 ?? 0,
        v.R20 ?? v.r20 ?? 0, v.R21 ?? v.r21 ?? 0, v.R22 ?? v.r22 ?? 1
      ];
    }
  }
  return null;
}

function extrairToken(nome, valor) {
  if (typeof valor === "number") return Math.round(valor);
  if (nome === "Material" && MAPA_MATERIAIS[valor] !== undefined) return MAPA_MATERIAIS[valor];
  if ((nome === "Shape" || nome === "shape") && MAPA_SHAPES[valor] !== undefined) return MAPA_SHAPES[valor];
  const num = Number(valor);
  return Number.isFinite(num) ? Math.round(num) : 0;
}

function gerarXmlCompleto(dadosServicos) {
  let contador = 0;
  let totalParts = 0;
  let totalItens = 0;
  let totalScripts = 0;
  const ignoradas = {};
  const novoId = () => "RBX" + (++contador);

  const processarPropriedades = (obj, classe) => {
    const nomeInstancia = obj.Nome || obj.Name || obj.name || classe;
    let p = `<string name="Name">${esc(nomeInstancia)}</string>`;
    const props = obj.Propriedades || obj.Properties || obj.properties || {};

    const ehBasePart =
      CLASSES_BASEPARTS.has(classe) ||
      Array.isArray(obj.Position) ||
      props.Position !== undefined ||
      props.CFrame !== undefined;

    if (ehBasePart) {
      totalParts++;
      const rawPos = extrairVector3(obj.Position) || extrairVector3(props.Position) || [0, 0, 0];
      const rawCF = extrairCFrame(props.CFrame) || extrairCFrame(obj.CFrame);
      const cfFinal = rawCF || [rawPos[0], rawPos[1], rawPos[2], 1, 0, 0, 0, 1, 0, 0, 0, 1];
      p += cframeXml("CFrame", cfFinal);

      const rawSize = extrairVector3(obj.Size) || extrairVector3(props.Size) || extrairVector3(props.size) || [4, 1.2, 2];
      p += `<Vector3 name="size"><X>${rawSize[0]}</X><Y>${rawSize[1]}</Y><Z>${rawSize[2]}</Z></Vector3>`;

      const rawColor = extrairColor3(obj.Color) || extrairColor3(props.Color) || extrairColor3(props.Color3) || [0.64, 0.64, 0.64];
      p += `<Color3 name="Color"><R>${rawColor[0]}</R><G>${rawColor[1]}</G><B>${rawColor[2]}</B></Color3>`;
      p += `<Color3uint8 name="Color3uint8">${packColor(rawColor[0], rawColor[1], rawColor[2])}</Color3uint8>`;

      const getSurface = (sName) => {
        const val = props[sName];
        if (val === undefined || val === null) return 0;
        return typeof val === "object" ? n(val.Valor ?? val.valor) : n(val);
      };
      p += `<token name="TopSurface">${getSurface("TopSurface")}</token>`;
      p += `<token name="BottomSurface">${getSurface("BottomSurface")}</token>`;
      p += `<token name="FrontSurface">${getSurface("FrontSurface")}</token>`;
      p += `<token name="BackSurface">${getSurface("BackSurface")}</token>`;
      p += `<token name="LeftSurface">${getSurface("LeftSurface")}</token>`;
      p += `<token name="RightSurface">${getSurface("RightSurface")}</token>`;

      const rawAnchored = props.Anchored !== undefined ? props.Anchored : (props.SF_Anchored !== undefined ? props.SF_Anchored : obj.Anchored);
      const isAnchored = typeof rawAnchored === "object" ? rawAnchored.Valor === true : (rawAnchored !== false);
      p += `<bool name="Anchored">${isAnchored}</bool>`;

      if (classe === "SpawnLocation") {
        p += `<bool name="Neutral">${props.Neutral !== false}</bool>`;
        p += `<float name="Duration">${n(props.Duration ?? 10)}</float>`;
        p += `<bool name="Enabled">${props.Enabled !== false}</bool>`;
      }
    }

    // ValueObjects
    const rawVal = props.Value !== undefined ? props.Value : (props.Valor !== undefined ? props.Valor : obj.Value);
    if (rawVal !== undefined && classe.endsWith("Value")) {
      const v = typeof rawVal === "object" && rawVal.Valor !== undefined ? rawVal.Valor : rawVal;
      switch (classe) {
        case "StringValue": p += `<string name="Value">${esc(v)}</string>`; break;
        case "IntValue": p += `<int name="Value">${Math.round(n(v))}</int>`; break;
        case "NumberValue": p += `<double name="Value">${n(v)}</double>`; break;
        case "BoolValue": p += `<bool name="Value">${v === true || v === "true"}</bool>`; break;
        case "Color3Value": {
          const col = extrairColor3(v) || [1, 1, 1];
          p += `<Color3 name="Value"><R>${col[0]}</R><G>${col[1]}</G><B>${col[2]}</B></Color3>`;
          break;
        }
        case "Vector3Value": {
          const vec = extrairVector3(v) || [0, 0, 0];
          p += `<Vector3 name="Value"><X>${vec[0]}</X><Y>${vec[1]}</Y><Z>${vec[2]}</Z></Vector3>`;
          break;
        }
        case "CFrameValue": {
          const cf = extrairCFrame(v) || [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1];
          p += cframeXml("Value", cf);
          break;
        }
      }
    }

    // Loop genérico de propriedades
    for (let [nomeBruto, v] of Object.entries(props)) {
      if (nomeBruto.startsWith("@") || v === undefined || v === null) continue;
      const nome = nomeBruto.replace(/^(SF_|SL_)/, "");

      if (ehBasePart && [
        "CFrame", "Color", "Color3", "Size", "size", "Position", "position",
        "Anchored", "Color3uint8", "TopSurface", "BottomSurface", "FrontSurface",
        "BackSurface", "LeftSurface", "RightSurface", "Neutral", "Duration", "Enabled"
      ].includes(nome)) continue;

      if (classe.endsWith("Value") && (nome === "Value" || nome === "Valor")) continue;

      let valor = (v && typeof v === "object" && (v.Valor !== undefined || v.valor !== undefined))
        ? (v.Valor ?? v.valor)
        : v;

      if (typeof valor === "boolean") {
        p += `<bool name="${nome}">${valor === true}</bool>`;
      } else if (typeof valor === "string") {
        if (CONTENT.has(nome)) {
          p += `<Content name="${nome}"><url>${esc(valor)}</url></Content>`;
        } else if (TOKENS.has(nome) || nome === "Shape") {
          p += `<token name="${nome === "Shape" ? "shape" : nome}">${extrairToken(nome, valor)}</token>`;
        } else {
          p += `<string name="${nome}">${esc(valor)}</string>`;
        }
      } else if (typeof valor === "number") {
        if (TOKENS.has(nome) || nome === "Shape") {
          p += `<token name="${nome === "Shape" ? "shape" : nome}">${extrairToken(nome, valor)}</token>`;
        } else if (INTS.has(nome)) {
          p += `<int name="${nome}">${Math.round(n(valor))}</int>`;
        } else if (DOUBLES.has(nome)) {
          p += `<double name="${nome}">${n(valor)}</double>`;
        } else {
          p += `<float name="${nome}">${n(valor)}</float>`;
        }
      } else if (typeof valor === "object") {
        const c3 = extrairColor3(valor);
        const v3 = extrairVector3(valor);
        const cf = extrairCFrame(valor);
        if (c3) {
          p += `<Color3 name="${nome}"><R>${c3[0]}</R><G>${c3[1]}</G><B>${c3[2]}</B></Color3>`;
        } else if (v3) {
          p += `<Vector3 name="${nome}"><X>${v3[0]}</X><Y>${v3[1]}</Y><Z>${v3[2]}</Z></Vector3>`;
        } else if (cf) {
          p += cframeXml(nome, cf);
        }
      }
    }

    // Scripts
    if (CLASSES_SCRIPT.has(classe)) {
      totalScripts++;
      const codigoScript =
        obj.Source ?? obj.source ?? obj.Codigo ?? obj.codigo ??
        props.Source ?? props.source ?? props.Codigo ??
        props.SF_Source ?? props.SL_Source ?? "";

      p += `<ProtectedString name="Source"><![CDATA[${cdata(codigoScript)}]]></ProtectedString>`;
      if (props.Disabled !== undefined || obj.Disabled !== undefined) {
        const dis = props.Disabled !== undefined ? props.Disabled : obj.Disabled;
        p += `<bool name="Disabled">${dis === true}</bool>`;
      } else if (props.Enabled !== undefined || obj.Enabled !== undefined) {
        const en = props.Enabled !== undefined ? props.Enabled : obj.Enabled;
        p += `<bool name="Disabled">${en === false}</bool>`;
      }
    }

    return p;
  };

  const converterItem = (obj, ctx = {}) => {
    if (!obj || typeof obj !== "object") return "";
    if (ehDoStudio(obj)) return "";

    let classe = obj.Classe || obj.ClassName || obj.classe || "Part";
    const nome = obj.Nome || obj.Name || obj.name || "";

    if (ctx.paiEhStarterPlayer && ESPECIAIS_STARTER_PLAYER[nome]) {
      classe = ESPECIAIS_STARTER_PLAYER[nome];
    }

    if (CLASSES_BLOQUEADAS.has(classe)) {
      ignoradas[classe] = (ignoradas[classe] || 0) + 1;
      return "";
    }

    totalItens++;
    const filhos = obj.Filhos || obj.Children || obj.filhos || [];
    const filhosXml = filhos.map((f) => converterItem(f)).join("");
    return `<Item class="${esc(classe)}" referent="${novoId()}"><Properties>${processarPropriedades(obj, classe)}</Properties>${filhosXml}</Item>`;
  };

  // 1. Workspace
  const workspaceObj = dadosServicos.Workspace || dadosServicos.workspace || { Filhos: [] };
  const propsWorkspace = {};
  for (const [nome, v] of Object.entries(workspaceObj.Propriedades || workspaceObj.Properties || {})) {
    if (nome !== "Name" && nome !== "FilteringEnabled") propsWorkspace[nome] = v;
  }
  const workspaceProps = processarPropriedades({ Nome: "Workspace", Propriedades: propsWorkspace }, "Workspace");
  const partsXml = (workspaceObj.Filhos || workspaceObj.Children || []).map((f) => converterItem(f)).join("\n");

  // 2. Lighting (Propriedades + Itens internos como Sky, Atmosphere, Bloom)
  const lightingObj = dadosServicos.Lighting || dadosServicos.lighting || { Filhos: [] };
  const propsLighting = {};
  for (const [nome, v] of Object.entries(lightingObj.Propriedades || lightingObj.Properties || {})) {
    if (nome !== "Name") propsLighting[nome] = v;
  }
  const lightingProps = processarPropriedades({ Nome: "Lighting", Propriedades: propsLighting }, "Lighting");
  const lightingXml = (lightingObj.Filhos || lightingObj.Children || []).map((f) => converterItem(f)).join("\n");

  // 3. Demais Serviços
  const servicosXml = SERVICOS_EXTRAS.map((nome) => {
    const s = dadosServicos[nome] || { Filhos: [] };
    const ctx = { paiEhStarterPlayer: nome === "StarterPlayer" };
    const filhos = (s.Filhos || s.Children || []).map((f) => converterItem(f, ctx)).join("\n");
    return `<Item class="${nome}" referent="${novoId()}"><Properties><string name="Name">${nome}</string></Properties>${filhos}</Item>`;
  }).join("\n");

  const xmlCompleto = `<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">
<External>null</External>
<External>nil</External>
<Item class="Workspace" referent="${novoId()}">
<Properties>
${workspaceProps}
<bool name="FilteringEnabled">true</bool>
</Properties>
${partsXml}
</Item>
<Item class="Lighting" referent="${novoId()}">
<Properties>
${lightingProps}
</Properties>
${lightingXml}
</Item>
${servicosXml}
</roblox>`;

  return { xml: xmlCompleto, totalParts, totalItens, totalScripts, ignoradas };
}

async function publicarNoRoblox(universeId, placeId, apiKey, xml) {
  const url = `https://apis.roblox.com/universes/v1/${universeId}/places/${placeId}/versions?versionType=Published`;
  const buffer = Buffer.from(xml, "utf-8");
  const r = await fetch(url, {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "Content-Type": "application/xml",
    },
    body: buffer,
  });
  const texto = await r.text();
  let json = null;
  try {
    json = JSON.parse(texto);
  } catch (e) {
    json = null;
  }
  return { ok: r.ok, status: r.status, texto, json };
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(200).json({ status: "online" });

  try {
    let dados = req.body;
    if (typeof dados === "string") {
      try { dados = JSON.parse(dados); } catch (e) {}
    }

    if (!dados || typeof dados !== "object") {
      return res.status(400).json({ status: "erro", erro: "Body inválido." });
    }

    let servicos = dados.Servicos || dados.servicos;
    if (!servicos) {
      let lista = dados.dadosMapa || dados.Workspace || dados;
      if (typeof lista === "string") {
        try { lista = JSON.parse(lista); } catch (e) {}
      }
      if (Array.isArray(lista)) {
        servicos = { Workspace: { Filhos: lista }, Lighting: { Filhos: [] } };
      } else if (lista && typeof lista === "object") {
        servicos = lista.Workspace ? lista : { Workspace: lista, Lighting: { Filhos: [] } };
      }
    }

    const { xml, totalParts, totalItens, totalScripts, ignoradas } = gerarXmlCompleto(servicos);

    const UNIVERSE_ID = process.env.ROBLOX_UNIVERSE_ID || dados.universeId;
    const PLACE_ID = process.env.ROBLOX_PLACE_ID || dados.placeId;
    const API_KEY = process.env.ROBLOX_OPEN_CLOUD_KEY || process.env.ROBLOX_API_KEY || dados.apiKey;

    if (!UNIVERSE_ID || !PLACE_ID || !API_KEY) {
      return res.status(200).json({
        status: "aviso",
        mensagem: "XML gerado, mas falta configurar as chaves da Roblox no painel da Vercel.",
        estatisticas: { totalParts, totalItens, totalScripts, ignoradas }
      });
    }

    const resultadoRoblox = await publicarNoRoblox(UNIVERSE_ID, PLACE_ID, API_KEY, xml);

    if (!resultadoRoblox.ok) {
      return res.status(resultadoRoblox.status).json({
        status: "erro_roblox",
        detalhes: resultadoRoblox.json || resultadoRoblox.texto
      });
    }

    return res.status(200).json({
      status: "sucesso",
      mensagem: "Mapa publicado com sucesso no Roblox!",
      estatisticas: { totalParts, totalItens, totalScripts, ignoradas }
    });

  } catch (erro) {
    console.error("[Erro Vercel]:", erro);
    return res.status(500).json({ status: "erro", erro: erro.message });
  }
}
