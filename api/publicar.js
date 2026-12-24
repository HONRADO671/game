// api/publicar.js
export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-api-key");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") {
    return res.status(405).json({ sucesso: false, erro: "Método não permitido" });
  }

  try {
    const raw = typeof req.body === "string" ? JSON.parse(req.body) : req.body;

    const universeId = String(raw.universeId || raw.UniverseId || "").trim();
    const placeId = String(raw.placeId || raw.PlaceId || "").trim();
    const apiKey = String(raw.apiKey || raw.ApiKey || "").trim();
    const mapData = raw.dadosMapa || raw.mapData || raw;

    if (!universeId || !placeId || !apiKey) {
      return res.status(400).json({
        sucesso: false,
        erro: "Parâmetros ausentes: universeId, placeId e apiKey são obrigatórios."
      });
    }

    // Gerador de XML .rbxlx
    let refId = 100;
    const getRef = () => `RBX_${refId++}`;

    const esc = (str) => {
      if (str === null || str === undefined) return "";
      return String(str)
        .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "") // remove caracteres de controle inválidos em XML
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&apos;");
    };

    const formatColor = (c) => {
      if (!c) return `<R>0.64</R><G>0.64</G><B>0.64</B>`;
      const r = typeof c.R === "number" ? c.R : (c[1] || 0.64);
      const g = typeof c.G === "number" ? c.G : (c[2] || 0.64);
      const b = typeof c.B === "number" ? c.B : (c[3] || 0.64);
      return `<R>${r}</R><G>${g}</G><B>${b}</B>`;
    };

    const formatVector3 = (tagName, v, defX = 4, defY = 1, defZ = 2) => {
      let x = defX, y = defY, z = defZ;
      if (v) {
        x = typeof v.X === "number" ? v.X : (v[1] !== undefined ? v[1] : defX);
        y = typeof v.Y === "number" ? v.Y : (v[2] !== undefined ? v[2] : defY);
        z = typeof v.Z === "number" ? v.Z : (v[3] !== undefined ? v[3] : defZ);
      }
      return `<Vector3 name="${tagName}"><X>${x}</X><Y>${y}</Y><Z>${z}</Z></Vector3>`;
    };

    const formatCFrame = (cf) => {
      let x = 0, y = 0, z = 0;
      let r00 = 1, r01 = 0, r02 = 0;
      let r10 = 0, r11 = 1, r12 = 0;
      let r20 = 0, r21 = 0, r22 = 1;

      if (Array.isArray(cf) && cf.length >= 12) {
        [x, y, z, r00, r01, r02, r10, r11, r12, r20, r21, r22] = cf;
      } else if (cf && typeof cf === "object") {
        x = cf.X || cf.x || 0;
        y = cf.Y || cf.y || 0;
        z = cf.Z || cf.z || 0;
      }

      return `<CoordinateFrame name="CFrame">
        <X>${x}</X><Y>${y}</Y><Z>${z}</Z>
        <R00>${r00}</R00><R01>${r01}</R01><R02>${r02}</R02>
        <R10>${r10}</R10><R11>${r11}</R11><R12>${r12}</R12>
        <R20>${r20}</R20><R21>${r21}</R21><R22>${r22}</R22>
      </CoordinateFrame>`;
    };

    const matTokens = {
      Plastic: 256, SmoothPlastic: 272, Neon: 1584, Wood: 512, WoodPlanks: 528,
      Concrete: 816, Metal: 1088, CorrodedMetal: 1056, DiamondPlate: 1072, Foil: 1040,
      Grass: 1280, Ice: 1536, Brick: 832, Sand: 1296, Fabric: 1328, Granite: 800,
      Marble: 784, Pebble: 848, Cobblestone: 864, Glass: 1568, ForceField: 1552
    };

    const shapeTokens = { Ball: 0, Block: 1, Cylinder: 2 };

    const serializeItem = (item) => {
      if (!item || typeof item !== "object") return "";
      const className = item.ClassName || item.className || "Part";
      const name = item.Name || item.name || className;
      const ref = getRef();

      let xmlProps = `<string name="Name">${esc(name)}</string>`;

      const isBasePart = ["Part", "SpawnLocation", "WedgePart", "CornerWedgePart", "TrussPart"].includes(className);

      if (isBasePart) {
        xmlProps += `<bool name="Anchored">${item.Anchored !== false}</bool>`;
        xmlProps += `<bool name="CanCollide">${item.CanCollide !== false}</bool>`;
        xmlProps += `<bool name="CastShadow">${item.CastShadow !== false}</bool>`;
        xmlProps += `<float name="Transparency">${item.Transparency || 0}</float>`;
        xmlProps += `<float name="Reflectance">${item.Reflectance || 0}</float>`;

        const matVal = matTokens[item.Material] || 256;
        xmlProps += `<token name="Material">${matVal}</token>`;

        // Sem studs (Smooth)
        xmlProps += `<token name="TopSurface">0</token>`;
        xmlProps += `<token name="BottomSurface">0</token>`;
        xmlProps += `<token name="FrontSurface">0</token>`;
        xmlProps += `<token name="BackSurface">0</token>`;
        xmlProps += `<token name="LeftSurface">0</token>`;
        xmlProps += `<token name="RightSurface">0</token>`;

        if (className === "Part") {
          const sVal = shapeTokens[item.Shape] !== undefined ? shapeTokens[item.Shape] : 1;
          xmlProps += `<token name="shape">${sVal}</token>`;
        }

        // Tamanho com 'size' em minúsculo
        xmlProps += formatVector3("size", item.Size, 4, 1, 2);
        xmlProps += formatCFrame(item.CFrame);
        xmlProps += `<Color3 name="Color">${formatColor(item.Color)}</Color3>`;

        if (className === "SpawnLocation") {
          xmlProps += `<bool name="Enabled">true</bool><int name="Duration">0</int>`;
        }
      } else if (className === "Script" || className === "LocalScript") {
        xmlProps += `<ProtectedString name="Source">${esc(item.Source || "")}</ProtectedString>`;
        xmlProps += `<bool name="Disabled">${item.Disabled === true}</bool>`;
      } else if (className === "Decal" || className === "Texture") {
        const tex = item.Texture || "";
        const url = tex.match(/^\d+$/) ? `rbxassetid://${tex}` : tex;
        xmlProps += `<Content name="Texture"><url>${esc(url)}</url></Content>`;
        xmlProps += `<token name="Face">${item.Face || 1}</token>`;
        xmlProps += `<float name="Transparency">${item.Transparency || 0}</float>`;
      } else if (className === "SpecialMesh") {
        xmlProps += `<Content name="MeshId"><url>${esc(item.MeshId || "")}</url></Content>`;
        xmlProps += `<Content name="TextureId"><url>${esc(item.TextureId || "")}</url></Content>`;
        xmlProps += formatVector3("Scale", item.Scale, 1, 1, 1);
      }

      let childrenXml = "";
      if (Array.isArray(item.Children)) {
        for (const child of item.Children) {
          childrenXml += serializeItem(child);
        }
      }

      return `<Item class="${className}" referent="${ref}"><Properties>${xmlProps}</Properties>${childrenXml}</Item>`;
    };

    // Montagem do documento .rbxlx
    let wsChildren = "";
    const rawWs = mapData.Workspace || mapData.workspace || (Array.isArray(mapData) ? mapData : (mapData.Itens || []));
    if (Array.isArray(rawWs)) {
      for (const item of rawWs) wsChildren += serializeItem(item);
    }

    let lightChildren = "";
    const rawLight = mapData.Lighting || mapData.lighting;
    if (Array.isArray(rawLight)) {
      for (const lItem of rawLight) lightChildren += serializeItem(lItem);
    }

    const xml = `<?xml version="1.0" encoding="utf-8"?>
<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">
  <External>null</External>
  <External>nil</External>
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
        <bool name="Anchored">true</bool>
        <BinaryString name="ClusterGridV3"></BinaryString>
        <BinaryString name="SmoothGrid">AQU=</BinaryString>
        <string name="Name">Terrain</string>
        <Vector3 name="size"><X>2048</X><Y>2048</Y><Z>2048</Z></Vector3>
      </Properties>
    </Item>
    ${wsChildren}
  </Item>
  <Item class="Lighting" referent="RBX_LIGHTING">
    <Properties>
      <string name="Name">Lighting</string>
    </Properties>
    ${lightChildren}
  </Item>
</roblox>`;

    const robloxUrl = `https://apis.roblox.com/universes/v1/${universeId}/places/${placeId}/versions?versionType=Published`;

    const rbxRes = await fetch(robloxUrl, {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "Content-Type": "application/xml"
      },
      body: xml
    });

    const resText = await rbxRes.text();

    if (!rbxRes.ok) {
      return res.status(500).json({
        sucesso: false,
        erro: `Roblox Open Cloud HTTP ${rbxRes.status}: ${resText}`
      });
    }

    return res.status(200).json({
      sucesso: true,
      mensagem: "Mapa publicado com sucesso no Roblox!",
      respostaRoblox: resText
    });
  } catch (err) {
    return res.status(500).json({ sucesso: false, erro: err.message });
  }
}
