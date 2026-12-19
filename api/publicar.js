// api/publicar.js (Vercel Serverless Function)
export const config = {
  maxDuration: 60,
  api: {
    bodyParser: {
      sizeLimit: "15mb",
    },
  },
};

const MATERIAL_MAP = {
  Plastic: 256,
  SmoothPlastic: 272,
  Neon: 1584,
  Wood: 512,
  WoodPlanks: 528,
  Marble: 848,
  Basalt: 816,
  Slate: 800,
  Concrete: 816,
  CorrodedMetal: 1040,
  DiamondPlate: 1056,
  Foil: 1072,
  Grass: 1280,
  Ice: 1536,
  Brick: 1312,
  Sand: 1296,
  Fabric: 1328,
  Granite: 832,
  Pebble: 864,
  Cobblestone: 880,
  Metal: 1088,
  Glass: 1568,
  ForceField: 1552,
};

const SHAPE_MAP = {
  Ball: 0,
  Block: 1,
  Cylinder: 2,
};

const SURFACE_MAP = {
  Smooth: 0,
  Glue: 1,
  Weld: 2,
  Studs: 3,
  Inlet: 4,
  Universal: 5,
  Hinge: 6,
  Motor: 7,
  SteppingMotor: 8,
};

const FACE_MAP = {
  Right: 0,
  Top: 1,
  Left: 2,
  Back: 3,
  Bottom: 4,
  Front: 5,
};

function esc(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function cdata(str) {
  if (str === null || str === undefined) return "";
  return String(str).replace(/]]>/g, "]]]]><![CDATA[>");
}

function formatarAsset(id) {
  if (!id || String(id).trim() === "") return null;
  let str = String(id).trim();
  if (/^\d+$/.test(str)) return `rbxassetid://${str}`;
  return str;
}

let contadorRef = 1;

function serializarItemParaXml(inst) {
  if (!inst || !inst.ClassName) return "";
  const ref = `RBX_${contadorRef++}`;
  const classe = esc(inst.ClassName);
  const props = inst.Propriedades || {};

  let xml = `<Item class="${classe}" referent="${ref}"><Properties>`;

  const isBasePart = [
    "Part",
    "WedgePart",
    "CornerWedgePart",
    "TrussPart",
    "SpawnLocation",
    "MeshPart",
  ].includes(inst.ClassName);

  // 1. TAMANHO REAL (OBRIGATORIAMENTE MINÚSCULO name="size" NO ROBLOX)
  const sizeVal = props.size || props.Size;
  if (sizeVal && typeof sizeVal === "object") {
    const x = Number(sizeVal.X) || 4;
    const y = Number(sizeVal.Y) || 1;
    const z = Number(sizeVal.Z) || 2;
    xml += `<Vector3 name="size"><X>${x}</X><Y>${y}</Y><Z>${z}</Z></Vector3>`;
  } else if (inst.Name === "Baseplate") {
    xml += `<Vector3 name="size"><X>2048</X><Y>16</Y><Z>2048</Z></Vector3>`;
  }

  // 2. CFRAME
  const cfVal = props.CFrame || props.cframe;
  if (cfVal && typeof cfVal === "object") {
    xml += `<CoordinateFrame name="CFrame">
      <X>${cfVal.X || 0}</X><Y>${cfVal.Y || 0}</Y><Z>${cfVal.Z || 0}</Z>
      <R00>${cfVal.R00 !== undefined ? cfVal.R00 : 1}</R00><R01>${cfVal.R01 || 0}</R01><R02>${cfVal.R02 || 0}</R02>
      <R10>${cfVal.R10 || 0}</R10><R11>${cfVal.R11 !== undefined ? cfVal.R11 : 1}</R11><R12>${cfVal.R12 || 0}</R12>
      <R20>${cfVal.R20 || 0}</R20><R21>${cfVal.R21 || 0}</R21><R22>${cfVal.R22 !== undefined ? cfVal.R22 : 1}</R22>
    </CoordinateFrame>`;
  } else if (inst.Name === "Baseplate") {
    xml += `<CoordinateFrame name="CFrame"><X>0</X><Y>-8</Y><Z>0</Z><R00>1</R00><R01>0</R01><R02>0</R02><R10>0</R10><R11>1</R11><R12>0</R12><R20>0</R20><R21>0</R21><R22>1</R22></CoordinateFrame>`;
  }

  // 3. SUPERFÍCIES LISAS (REMOVE OS STUDS AUTOMATICAMENTE)
  if (isBasePart) {
    let topS = 0; // Smooth
    let btmS = 0; // Smooth
    if (props.TopSurface && SURFACE_MAP[props.TopSurface] !== undefined)
      topS = SURFACE_MAP[props.TopSurface];
    if (props.BottomSurface && SURFACE_MAP[props.BottomSurface] !== undefined)
      btmS = SURFACE_MAP[props.BottomSurface];

    xml += `<token name="TopSurface">${topS}</token>`;
    xml += `<token name="BottomSurface">${btmS}</token>`;
    xml += `<token name="LeftSurface">0</token>`;
    xml += `<token name="RightSurface">0</token>`;
    xml += `<token name="FrontSurface">0</token>`;
    xml += `<token name="BackSurface">0</token>`;
  }

  // 4. FORMA (shape minúsculo)
  if (inst.ClassName === "Part") {
    let shapeNum = 1; // Block
    if (props.Shape && SHAPE_MAP[props.Shape] !== undefined)
      shapeNum = SHAPE_MAP[props.Shape];
    xml += `<token name="shape">${shapeNum}</token>`;
  }

  // 5. MATERIAL
  if (props.Material !== undefined) {
    const matNum =
      typeof props.Material === "number"
        ? props.Material
        : MATERIAL_MAP[props.Material] || 256;
    xml += `<token name="Material">${matNum}</token>`;
  }

  // 6. FACE (Texture / Decal)
  if (props.Face !== undefined) {
    const faceNum =
      typeof props.Face === "number" ? props.Face : FACE_MAP[props.Face] || 1;
    xml += `<token name="Face">${faceNum}</token>`;
  }

  // 7. DEMAIS PROPRIEDADES (Cores, Scripts, Texturas, Booleans)
  for (const [k, v] of Object.entries(props)) {
    if (
      [
        "size",
        "Size",
        "CFrame",
        "cframe",
        "Shape",
        "shape",
        "TopSurface",
        "BottomSurface",
        "LeftSurface",
        "RightSurface",
        "FrontSurface",
        "BackSurface",
        "Material",
        "Face",
      ].includes(k)
    )
      continue;

    const nomeProp = esc(k);

    if (v === null || v === undefined) continue;

    if (typeof v === "boolean") {
      xml += `<bool name="${nomeProp}">${v ? "true" : "false"}</bool>`;
    } else if (typeof v === "number") {
      xml += `<float name="${nomeProp}">${v}</float>`;
    } else if (typeof v === "string") {
      if (k === "Source" || k === "Script") {
        xml += `<ProtectedString name="Source"><![CDATA[${cdata(v)}]]></ProtectedString>`;
      } else if (
        [
          "Texture",
          "MeshId",
          "TextureID",
          "ColorMap",
          "NormalMap",
          "MetalnessMap",
          "RoughnessMap",
        ].includes(k)
      ) {
        const url = formatarAsset(v);
        if (url)
          xml += `<Content name="${nomeProp}"><url>${esc(url)}</url></Content>`;
        else xml += `<Content name="${nomeProp}"><null></null></Content>`;
      } else {
        xml += `<string name="${nomeProp}">${esc(v)}</string>`;
      }
    } else if (
      typeof v === "object" &&
      v.R !== undefined &&
      v.G !== undefined &&
      v.B !== undefined
    ) {
      xml += `<Color3 name="${nomeProp}"><R>${v.R}</R><G>${v.G}</G><B>${v.B}</B></Color3>`;
    } else if (
      typeof v === "object" &&
      v.X !== undefined &&
      v.Y !== undefined &&
      v.Z !== undefined
    ) {
      xml += `<Vector3 name="${nomeProp}"><X>${v.X}</X><Y>${v.Y}</Y><Z>${v.Z}</Z></Vector3>`;
    }
  }

  // Baseplate padrão se não tiver nome nem ancoragem definidos
  if (inst.Name === "Baseplate") {
    if (props.Anchored === undefined)
      xml += `<bool name="Anchored">true</bool>`;
    if (props.CanCollide === undefined)
      xml += `<bool name="CanCollide">true</bool>`;
  }

  xml += `</Properties>`;

  // Se for a Baseplate e não tiver a textura de grid, adiciona a textura lisa padrão do Roblox Studio
  let temTextureFilho = false;
  if (Array.isArray(inst.Filhos)) {
    for (const f of inst.Filhos) {
      if (f.ClassName === "Texture") temTextureFilho = true;
      xml += serializarItemParaXml(f);
    }
  }

  if (inst.Name === "Baseplate" && !temTextureFilho) {
    const refTex = `RBX_${contadorRef++}`;
    xml += `<Item class="Texture" referent="${refTex}"><Properties>
      <string name="Name">Texture</string>
      <token name="Face">1</token>
      <float name="StudsPerTileU">16</float>
      <float name="StudsPerTileV">16</float>
      <Content name="Texture"><url>rbxassetid://6372755229</url></Content>
      <float name="Transparency">0.8</float>
      <Color3 name="Color3"><R>0</R><G>0</G><B>0</B></Color3>
    </Properties></Item>`;
  }

  xml += `</Item>`;
  return xml;
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res
      .status(405)
      .json({ sucesso: false, erro: "Método não permitido" });
  }

  try {
    const corpo = req.body || {};
    let dadosMapa = corpo.dadosMapa;

    if (typeof dadosMapa === "string") {
      try {
        dadosMapa = JSON.parse(dadosMapa);
      } catch (e) {
        return res
          .status(400)
          .json({ sucesso: false, erro: "JSON do mapa inválido: " + e.message });
      }
    }

    const universeId =
      corpo.universeId ||
      corpo.idUniversal ||
      process.env.ROBLOX_UNIVERSE_ID;
    const placeId =
      corpo.placeId ||
      corpo.idLocal ||
      process.env.ROBLOX_PLACE_ID;
    const apiKey =
      corpo.apiKey ||
      corpo.ApiKey ||
      process.env.ROBLOX_OPEN_CLOUD_KEY;

    if (!universeId || !placeId || !apiKey) {
      return res
        .status(400)
        .json({ sucesso: false, erro: "PlaceId, UniverseId ou ApiKey ausentes." });
    }

    const servicos = (dadosMapa && dadosMapa.Servicos) || {};
    const workspaceDados = servicos.Workspace || { Filhos: [] };
    const lightingDados = servicos.Lighting || { Filhos: [] };

    contadorRef = 1;

    // Gerar XML completo do Roblox
    let xmlCompleto = `<?xml version="1.0" encoding="utf-8"?>
<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">
  <External>null</External>
  <Item class="Workspace" referent="RBX_WORKSPACE">
    <Properties>
      <string name="Name">Workspace</string>
      <bool name="FilteringEnabled">true</bool>
    </Properties>`;

    let temBaseplate = false;
    for (const f of workspaceDados.Filhos || []) {
      if (f.Name === "Baseplate") temBaseplate = true;
      xmlCompleto += serializarItemParaXml(f);
    }

    // Se o mapa não tiver Baseplate, gera uma plana e lisa automaticamente
    if (!temBaseplate) {
      xmlCompleto += serializarItemParaXml({
        ClassName: "Part",
        Name: "Baseplate",
        Propriedades: {
          Name: "Baseplate",
          Anchored: true,
          CanCollide: true,
          Material: "SmoothPlastic",
          Color: { R: 0.38, G: 0.37, B: 0.38 },
          Size: { X: 2048, Y: 16, Z: 2048 },
          CFrame: { X: 0, Y: -8, Z: 0 },
          TopSurface: "Smooth",
          BottomSurface: "Smooth",
        },
      });
    }

    xmlCompleto += `</Item>
  <Item class="Lighting" referent="RBX_LIGHTING">
    <Properties>
      <string name="Name">Lighting</string>
    </Properties>`;

    for (const f of lightingDados.Filhos || []) {
      xmlCompleto += serializarItemParaXml(f);
    }

    xmlCompleto += `</Item></roblox>`;

    // Publicar no Roblox Open Cloud
    const urlUpload = `https://apis.roblox.com/universes/v1/${universeId}/places/${placeId}/versions?versionType=Published`;
    const resp = await fetch(urlUpload, {
      method: "POST",
      headers: {
        "x-api-key": apiKey.trim(),
        "Content-Type": "application/xml",
      },
      body: xmlCompleto,
    });

    const textoResposta = await resp.text();

    if (!resp.ok) {
      return res.status(resp.status).json({
        sucesso: false,
        erro: `Roblox Open Cloud HTTP ${resp.status}: ${textoResposta}`,
      });
    }

    return res.status(200).json({
      sucesso: true,
      mensagem: "Mapa publicado com sucesso no Roblox!",
      respostaRoblox: textoResposta,
    });
  } catch (err) {
    return res.status(500).json({ sucesso: false, erro: err.message });
  }
}
