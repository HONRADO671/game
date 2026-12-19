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
  
  // Ignora Camera e Terrain se vierem duplicados (já criamos os oficiais)
  if (inst.ClassName === "Camera" || inst.ClassName === "Terrain") return "";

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

  // 1. TAMANHO REAL (no XML do Roblox é 'size' minúsculo para BaseParts)
  if (isBasePart) {
    const sizeVal = props.size || props.Size;
    if (sizeVal && typeof sizeVal === "object" && typeof sizeVal.X === "number") {
      xml += `<Vector3 name="size"><X>${sizeVal.X}</X><Y>${sizeVal.Y}</Y><Z>${sizeVal.Z}</Z></Vector3>`;
    } else if (inst.Name === "Baseplate") {
      xml += `<Vector3 name="size"><X>2048</X><Y>16</Y><Z>2048</Z></Vector3>`;
    } else {
      xml += `<Vector3 name="size"><X>4</X><Y>1</Y><Z>2</Z></Vector3>`;
    }

    // 2. CFRAME
    const cfVal = props.CFrame || props.cframe;
    if (cfVal && typeof cfVal === "object" && typeof cfVal.X === "number") {
      xml += `<CoordinateFrame name="CFrame">
        <X>${cfVal.X || 0}</X><Y>${cfVal.Y || 0}</Y><Z>${cfVal.Z || 0}</Z>
        <R00>${cfVal.R00 !== undefined ? cfVal.R00 : 1}</R00><R01>${cfVal.R01 || 0}</R01><R02>${cfVal.R02 || 0}</R02>
        <R10>${cfVal.R10 || 0}</R10><R11>${cfVal.R11 !== undefined ? cfVal.R11 : 1}</R11><R12>${cfVal.R12 || 0}</R12>
        <R20>${cfVal.R20 || 0}</R20><R21>${cfVal.R21 || 0}</R21><R22>${cfVal.R22 !== undefined ? cfVal.R22 : 1}</R22>
      </CoordinateFrame>`;
    } else if (inst.Name === "Baseplate") {
      xml += `<CoordinateFrame name="CFrame"><X>0</X><Y>-8</Y><Z>0</Z><R00>1</R00><R01>0</R01><R02>0</R02><R10>0</R10><R11>1</R11><R12>0</R12><R20>0</R20><R21>0</R21><R22>1</R22></CoordinateFrame>`;
    }

    // 3. SUPERFÍCIES LISAS (Remove studs de peças e do chão)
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
  }

  // 6. FACE (Texture / Decal)
  if (props.Face !== undefined) {
    const faceNum =
      typeof props.Face === "number" ? props.Face : FACE_MAP[props.Face] || 1;
    xml += `<token name="Face">${faceNum}</token>`;
  }

  // Garante que o Nome seja sempre salvo
  const nomeFinal = props.Name || inst.Name || inst.ClassName;
  xml += `<string name="Name">${esc(nomeFinal)}</string>`;

  // 7. DEMAIS PROPRIEDADES (Valores seguros, sem [object Object])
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
        "Name",
      ].includes(k)
    )
      continue;

    const nomeProp = esc(k);
    if (v === null || v === undefined) continue;

    if (typeof v === "boolean") {
      xml += `<bool name="${nomeProp}">${v ? "true" : "false"}</bool>`;
    } else if (typeof v === "number") {
      if (k === "BrickColor") {
        xml += `<int name="BrickColor">${Math.floor(v)}</int>`;
      } else {
        xml += `<float name="${nomeProp}">${v}</float>`;
      }
    } else if (typeof v === "string") {
      if (k === "Source" || k === "Script") {
        xml += `<ProtectedString name="Source"><![CDATA[${cdata(v)}]]></ProtectedString>`;
      } else if (
        [
          "Texture",
          "MeshId",
          "TextureId",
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
      typeof v.R === "number" &&
      typeof v.G === "number" &&
      typeof v.B === "number"
    ) {
      xml += `<Color3 name="${nomeProp}"><R>${v.R}</R><G>${v.G}</G><B>${v.B}</B></Color3>`;
    } else if (
      typeof v === "object" &&
      typeof v.X === "number" &&
      typeof v.Y === "number" &&
      typeof v.Z === "number"
    ) {
      xml += `<Vector3 name="${nomeProp}"><X>${v.X}</X><Y>${v.Y}</Y><Z>${v.Z}</Z></Vector3>`;
    }
  }

  if (inst.Name === "Baseplate") {
    if (props.Anchored === undefined) xml += `<bool name="Anchored">true</bool>`;
    if (props.CanCollide === undefined) xml += `<bool name="CanCollide">true</bool>`;
  }

  xml += `</Properties>`;

  // Filhos recursivos
  if (Array.isArray(inst.Filhos)) {
    for (const f of inst.Filhos) {
      xml += serializarItemParaXml(f);
    }
  }

  xml += `</Item>`;
  return xml;
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ sucesso: false, erro: "Método não permitido" });
  }

  try {
    const corpo = req.body || {};

    // Suporta chaves maiúsculas ou minúsculas vindas do servidor do Roblox
    let dadosBrutos =
      corpo.dadosMapa ||
      corpo.DadosMapa ||
      corpo.mapa ||
      corpo.Mapa ||
      corpo.conteudo ||
      corpo.Conteudo ||
      corpo.json ||
      corpo.dados;

    let dadosMapa = dadosBrutos;
    if (typeof dadosBrutos === "string") {
      try {
        dadosMapa = JSON.parse(dadosBrutos);
      } catch (e) {
        return res.status(400).json({ sucesso: false, erro: "JSON do mapa inválido: " + e.message });
      }
    }

    const universeId = String(
      corpo.universeId ||
      corpo.UniverseId ||
      corpo.idUniversal ||
      corpo.IdUniversal ||
      process.env.ROBLOX_UNIVERSE_ID ||
      ""
    ).trim();

    const placeId = String(
      corpo.placeId ||
      corpo.PlaceId ||
      corpo.idLocal ||
      corpo.IdLocal ||
      process.env.ROBLOX_PLACE_ID ||
      ""
    ).trim();

    const apiKey = String(
      corpo.apiKey ||
      corpo.ApiKey ||
      corpo.apikey ||
      process.env.ROBLOX_OPEN_CLOUD_KEY ||
      ""
    ).trim();

    if (!universeId || !placeId || !apiKey) {
      return res.status(400).json({
        sucesso: false,
        erro: `Dados incompletos: PlaceId=${placeId}, UniverseId=${universeId}, ApiKeyPresente=${apiKey.length > 0}`,
      });
    }

    const servicos = (dadosMapa && dadosMapa.Servicos) || {};
    const workspaceDados = servicos.Workspace || { Filhos: [] };
    const lightingDados = servicos.Lighting || { Filhos: [] };

    contadorRef = 1;

    // XML COMPLETO VÁLIDO PELO SCHEMA DO ROBLOX COM CAMERA E TERRAIN OBRIGATÓRIOS
    let xmlCompleto = `<?xml version="1.0" encoding="utf-8"?>
<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">
  <External>null</External>
  <Item class="Workspace" referent="RBX_WORKSPACE">
    <Properties>
      <string name="Name">Workspace</string>
      <bool name="FilteringEnabled">true</bool>
    </Properties>
    <Item class="Camera" referent="RBX_CAMERA">
      <Properties>
        <string name="Name">Camera</string>
      </Properties>
    </Item>
    <Item class="Terrain" referent="RBX_TERRAIN">
      <Properties>
        <string name="Name">Terrain</string>
        <BinaryString name="ClusterGridV3"></BinaryString>
        <BinaryString name="SmoothGrid"><![CDATA[AQU=]]></BinaryString>
      </Properties>
    </Item>`;

    let temBaseplate = false;
    for (const f of workspaceDados.Filhos || []) {
      if (f.Name === "Baseplate") temBaseplate = true;
      xmlCompleto += serializarItemParaXml(f);
    }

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

    xmlCompleto += `</Item>
  <Item class="ReplicatedStorage" referent="RBX_REPLICATED_STORAGE">
    <Properties><string name="Name">ReplicatedStorage</string></Properties>
  </Item>
  <Item class="ServerScriptService" referent="RBX_SERVER_SCRIPT_SERVICE">
    <Properties><string name="Name">ServerScriptService</string></Properties>
  </Item>
  <Item class="StarterGui" referent="RBX_STARTER_GUI">
    <Properties><string name="Name">StarterGui</string></Properties>
  </Item>
</roblox>`;

    // ENVIO PARA O ROBLOX OPEN CLOUD COM APPLICATION/OCTET-STREAM OBRIGATÓRIO
    const urlUpload = `https://apis.roblox.com/universes/v1/${universeId}/places/${placeId}/versions?versionType=Published`;
    const bufferArquivo = Buffer.from(xmlCompleto, "utf-8");

    const resp = await fetch(urlUpload, {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "Content-Type": "application/octet-stream",
      },
      body: bufferArquivo,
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
