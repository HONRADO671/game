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

const INTS = new Set(["BorderSizePixel", "ZIndex", "TextSize", "LightEmission", "StarCount", "BrickColor", "LayoutOrder"]);
const DOUBLES = new Set(["TimePosition", "PlaybackRange"]);
const TOKENS = new Set([
  "Material", "Shape", "shape", "formFactorRaw", "FormFactor",
  "BackSurface", "BottomSurface", "FrontSurface", "LeftSurface", "RightSurface", "TopSurface",
  "Font", "TextXAlignment", "TextYAlignment", "ScaleType", "CameraType"
]);
const CONTENT = new Set([
  "MeshId", "TextureID", "SoundId", "Image", "Texture", "CursorIcon",
  "SkyboxBk", "SkyboxDn", "SkyboxFt", "SkyboxLf", "SkyboxRt", "SkyboxUp",
  "SunTextureId", "MoonTextureId", "LinkedSource"
]);

const ehDoStudio = (obj) => {
  const nome = String(obj.Nome || obj.Name || obj.name || "");
  const props = obj.Propriedades || obj.Properties || obj.properties || {};
  return (
    !!props["@StudioFusionSistema"] ||
    !!props["@StudioFusionIgnore"] ||
    nome.startsWith("StudioFusion") ||
    nome.startsWith("Sandbox_") ||
    nome === "FlyFocus" ||
    nome === "FlyCameraFocus"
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
        "BackSurface", "LeftSurface", "RightSurface"
      ].includes(nome)) continue;

      if (classe.endsWith("Value") && (nome === "Value" || nome === "Valor")) continue;

      let tipoDeclarado = v?.Tipo || v?.tipo;
      let valor = (v && typeof v === "object" && (v.Valor !== undefined || v.valor !== undefined))
        ? (v.Valor ?? v.valor)
        : v;

      if (tipoDeclarado) {
        switch (tipoDeclarado) {
          case "Valor": {
            if (typeof valor === "boolean") {
              p += `<bool name="${nome}">${valor === true}</bool>`;
            } else if (typeof valor === "string") {
              if (v.Conteudo === true || CONTENT.has(nome)) {
                if (valor) p += `<Content name="${nome}"><url>${esc(valor)}</url></Content>`;
              } else {
                p += `<string name="${nome}">${esc(valor)}</string>`;
              }
            } else if (typeof valor === "number") {
              if (TOKENS.has(nome) || nome === "Shape") {
                p += `<token name="${nome === "Shape" ? "shape" : nome}">${extrairToken(nome, valor)}</token>`;
              } else if (v.TipoNum === "int64") {
                p += `<int64 name="${nome}">${Math.round(n(valor))}</int64>`;
              } else if (v.TipoNum === "double" || DOUBLES.has(nome)) {
                p += `<double name="${nome}">${n(valor)}</double>`;
              } else if (v.TipoNum === "int" || INTS.has(nome)) {
                p += `<int name="${nome}">${Math.round(n(valor))}</int>`;
              } else {
                p += `<float name="${nome}">${n(valor)}</float>`;
              }
            }
            break;
          }
          case "Enum":
            p += `<token name="${nome === "Shape" ? "shape" : nome}">${extrairToken(nome, valor)}</token>`;
            break;
          case "Color3": {
            const col = extrairColor3(v) || extrairColor3(valor) || [1, 1, 1];
            p += `<Color3 name="${nome}"><R>${col[0]}</R><G>${col[1]}</G><B>${col[2]}</B></Color3>`;
            break;
          }
          case "Vector3": {
            const vec = extrairVector3(v) || extrairVector3(valor) || [0, 0, 0];
            p += `<Vector3 name="${nome}"><X>${vec[0]}</X><Y>${vec[1]}</Y><Z>${vec[2]}</Z></Vector3>`;
            break;
          }
          case "Vector2": {
            const vx = n(v.X ?? valor?.[0]);
            const vy = n(v.Y ?? valor?.[1]);
            p += `<Vector2 name="${nome}"><X>${vx}</X><Y>${vy}</Y></Vector2>`;
            break;
          }
          case "UDim2": {
            const xs = n(v.XScale ?? valor?.XScale ?? valor?.XS);
            const xo = n(v.XOffset ?? valor?.XOffset ?? valor?.XO);
            const ys = n(v.YScale ?? valor?.YScale ?? valor?.YS);
            const yo = n(v.YOffset ?? valor?.YOffset ?? valor?.YO);
            p += `<UDim2 name="${nome}"><XS>${xs}</XS><XO>${xo}</XO><YS>${ys}</YS><YO>${yo}</YO></UDim2>`;
            break;
          }
          case "UDim": {
            const s = n(v.Scale ?? valor?.Scale ?? valor?.S);
            const o = n(v.Offset ?? valor?.Offset ?? valor?.O);
            p += `<UDim name="${nome}"><S>${s}</S><O>${o}</O></UDim>`;
            break;
          }
          case "BrickColor":
            p += `<int name="${nome}">${Math.round(n(valor))}</int>`;
            break;
          case "NumberRange":
            p += `<NumberRange name="${nome}">${n(v.Min)} ${n(v.Max)} </NumberRange>`;
            break;
          case "NumberSequence":
            if (Array.isArray(v.Pontos)) {
              p += `<NumberSequence name="${nome}">${v.Pontos.map((k) => `${n(k[0])} ${n(k[1])} ${n(k[2])} `).join("")}</NumberSequence>`;
            }
            break;
          case "ColorSequence":
            if (Array.isArray(v.Pontos)) {
              p += `<ColorSequence name="${nome}">${v.Pontos.map((k) => `${n(k[0])} ${n(k[1])} ${n(k[2])} ${n(k[3])} 0 `).join("")}</ColorSequence>`;
            }
            break;
          case "Rect":
            p += `<Rect2D name="${nome}"><min><X>${n(v.MinX)}</X><Y>${n(v.MinY)}</Y></min><max><X>${n(v.MaxX)}</X><Y>${n(v.MaxY)}</Y></max></Rect2D>`;
            break;
          case "CFrame": {
            const cf = extrairCFrame(v) || extrairCFrame(valor);
            if (cf) p += cframeXml(nome, cf);
            break;
          }
        }
      } else {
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
        } else if (Array.isArray(valor)) {
          if (valor.length === 2) {
            p += `<Vector2 name="${nome}"><X>${n(valor[0])}</X><Y>${n(valor[1])}</Y></Vector2>`;
          } else if (valor.length === 3) {
            p += `<Vector3 name="${nome}"><X>${n(valor[0])}</X><Y>${n(valor[1])}</Y><Z>${n(valor[2])}</Z></Vector3>`;
          } else if (valor.length === 12) {
            p += cframeXml(nome, valor);
          }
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

  // Workspace
  const workspaceObj = dadosServicos.Workspace || dadosServicos.workspace || { Filhos: [] };
  let baseplateJaAdicionada = false;
  const filhosLimpos = (workspaceObj.Filhos || workspaceObj.Children || []).filter((item) => {
    const n = item.Nome || item.Name || item.name;
    if (n === "Baseplate") {
      if (baseplateJaAdicionada) return false;
      baseplateJaAdicionada = true;
    }
    return true;
  });

  const propsWorkspace = {};
  for (const [nome, v] of Object.entries(workspaceObj.Propriedades || workspaceObj.Properties || {})) {
    if (nome !== "Name" && nome !== "FilteringEnabled") propsWorkspace[nome] = v;
  }
  const workspaceProps = processarPropriedades({ Nome: "Workspace", Propriedades: propsWorkspace }, "Workspace");
  const partsXml = filhosLimpos.map((f) => converterItem(f)).join("\n");

  // Lighting
  const lightingObj = dadosServicos.Lighting || dadosServicos.lighting || { Filhos: [] };
  const propsLighting = {};
  for (const [nome, v] of Object.entries(lightingObj.Propriedades || lightingObj.Properties || {})) {
    if (nome !== "Name") propsLighting[nome] = v;
  }
  const lightingProps = processarPropriedades({ Nome: "Lighting", Propriedades: propsLighting }, "Lighting");
  const lightingXml = (lightingObj.Filhos || lightingObj.Children || []).map((f) => converterItem(f)).join("\n");

  // Demais Serviços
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

export { gerarXmlCompleto };

export default async function handler(req, res) {
  // Configuração CORS para o Roblox
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(200).json({ status: "online", modo: "Editor Completo de Peças" });
  }

  try {
    let dados = req.body;
    if (typeof dados === "string") {
      try {
        dados = JSON.parse(dados);
      } catch (e) {
        return res.status(400).json({ status: "erro", erro: "Body não é um JSON válido." });
      }
    }

    if (!dados || typeof dados !== "object") {
      return res.status(400).json({ status: "erro", erro: "Body vazio ou inválido." });
    }

    // Suporte flexível tanto para 'Servicos' quanto para 'dadosMapa'
    let servicos = dados.Servicos || dados.servicos;

    if (!servicos) {
      let lista = dados.dadosMapa || dados.Workspace || dados;
      if (typeof lista === "string") {
        try { lista = JSON.parse(lista); } catch (e) {}
      }

      if (Array.isArray(lista)) {
        servicos = { Workspace: { Filhos: lista } };
      } else if (lista && typeof lista === "object") {
        if (lista.Filhos || lista.Children) {
          servicos = { Workspace: lista };
        } else if (lista.Workspace || lista.workspace) {
          servicos = lista;
        } else {
          servicos = { Workspace: { Filhos: [lista] } };
        }
      } else {
        return res.status(400).json({ status: "erro", erro: "Formato de dados não reconhecido." });
      }
    }

    // Gera o XML
    const { xml, totalParts, totalItens, totalScripts, ignoradas } = gerarXmlCompleto(servicos);

    // Chaves da Roblox Open Cloud
    const UNIVERSE_ID = process.env.ROBLOX_UNIVERSE_ID || dados.universeId;
    const PLACE_ID = process.env.ROBLOX_PLACE_ID || dados.placeId;
    const API_KEY = process.env.ROBLOX_OPEN_CLOUD_KEY || process.env.ROBLOX_API_KEY || dados.apiKey;

    if (!UNIVERSE_ID || !PLACE_ID || !API_KEY) {
      return res.status(200).json({
        status: "aviso",
        mensagem: "XML gerado com sucesso, mas variáveis de ambiente (ROBLOX_UNIVERSE_ID, ROBLOX_PLACE_ID, ROBLOX_OPEN_CLOUD_KEY) não estão configuradas na Vercel.",
        estatisticas: { totalParts, totalItens, totalScripts, ignoradas },
        tamanhoXml: xml.length
      });
    }

    // Envia para o Roblox
    const resultadoRoblox = await publicarNoRoblox(UNIVERSE_ID, PLACE_ID, API_KEY, xml);

    if (!resultadoRoblox.ok) {
      return res.status(resultadoRoblox.status).json({
        status: "erro_roblox",
        erro: "Erro ao publicar no Roblox Open Cloud",
        detalhes: resultadoRoblox.json || resultadoRoblox.texto
      });
    }

    return res.status(200).json({
      status: "sucesso",
      mensagem: "Publicado com sucesso no Roblox!",
      versaoPublicada: resultadoRoblox.json?.versionNumber || resultadoRoblox.texto,
      estatisticas: { totalParts, totalItens, totalScripts, ignoradas }
    });

  } catch (erro) {
    console.error("[Erro Vercel]:", erro);
    return res.status(500).json({
      status: "erro",
      erro: erro.message || "Erro interno do servidor."
    });
  }
}
