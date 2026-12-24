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

    let refId = 10;
    const getRef = () => `RBX${refId++}`;

    const esc = (str) => {
      if (str === null || str === undefined) return "";
      return String(str)
        .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F]/g, "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&apos;");
    };

    const num = (val, def = 0) => {
      const n = Number(val);
      return isFinite(n) ? n : def;
    };

    const formatColorUint8 = (c) => {
      let r = 0.64, g = 0.64, b = 0.64;
      if (c && typeof c === "object") {
        r = c.R !== undefined ? c.R : (c.r !== undefined ? c.r : (c[0] !== undefined ? c[0] : 0.64));
        g = c.G !== undefined ? c.G : (c.g !== undefined ? c.g : (c[1] !== undefined ? c[1] : 0.64));
        b = c.B !== undefined ? c.B : (c.b !== undefined ? c.b : (c[2] !== undefined ? c[2] : 0.64));
      }
      if (r > 1 || g > 1 || b > 1) { r /= 255; g /= 255; b /= 255; }
      const ri = Math.max(0, Math.min(255, Math.round(num(r, 0.64) * 255)));
      const gi = Math.max(0, Math.min(255, Math.round(num(g, 0.64) * 255)));
      const bi = Math.max(0, Math.min(255, Math.round(num(b, 0.64) * 255)));
      return (((0xFF << 24) | (ri << 16) | (gi << 8) | bi) >>> 0);
    };

    const formatColor3 = (tagName, c) => {
      let r = 1, g = 1, b = 1;
      if (c && typeof c === "object") {
        r = c.R !== undefined ? c.R : (c.r !== undefined ? c.r : (c[0] !== undefined ? c[0] : 1));
        g = c.G !== undefined ? c.G : (c.g !== undefined ? c.g : (c[1] !== undefined ? c[1] : 1));
        b = c.B !== undefined ? c.B : (c.b !== undefined ? c.b : (c[2] !== undefined ? c[2] : 1));
      }
      if (r > 1 || g > 1 || b > 1) { r /= 255; g /= 255; b /= 255; }
      return `<Color3 name="${tagName}"><R>${num(r, 1)}</R><G>${num(g, 1)}</G><B>${num(b, 1)}</B></Color3>`;
    };

    const formatVector3 = (tagName, v, defX = 4, defY = 1, defZ = 2) => {
      let x = defX, y = defY, z = defZ;
      if (v && typeof v === "object") {
        x = v.X !== undefined ? v.X : (v.x !== undefined ? v.x : (v[0] !== undefined ? v[0] : defX));
        y = v.Y !== undefined ? v.Y : (v.y !== undefined ? v.y : (v[1] !== undefined ? v[1] : defY));
        z = v.Z !== undefined ? v.Z : (v.z !== undefined ? v.z : (v[2] !== undefined ? v[2] : defZ));
      }
      return `<Vector3 name="${tagName}"><X>${num(x, defX)}</X><Y>${num(y, defY)}</Y><Z>${num(z, defZ)}</Z></Vector3>`;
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
        <X>${num(x)}</X><Y>${num(y)}</Y><Z>${num(z)}</Z>
        <R00>${num(r00, 1)}</R00><R01>${num(r01)}</R01><R02>${num(r02)}</R02>
        <R10>${num(r10)}</R10><R11>${num(r11, 1)}</R11><R12>${num(r12)}</R12>
        <R20>${num(r20)}</R20><R21>${num(r21)}</R21><R22>${num(r22, 1)}</R22>
      </CoordinateFrame>`;
    };

    const matTokens = {
      Plastic: 256, SmoothPlastic: 272, Neon: 1584, Wood: 512, WoodPlanks: 528,
      Concrete: 816, Metal: 1088, CorrodedMetal: 1056, DiamondPlate: 1072, Foil: 1040,
      Grass: 1280, Ice: 1536, Brick: 832, Sand: 1296, Fabric: 1328, Granite: 800,
      Marble: 784, Pebble: 848, Cobblestone: 864, Glass: 1568, ForceField: 1552
    };

    const shapeTokens = { Ball: 0, Block: 1, Cylinder: 2 };
    const isInstanceObj = (obj) => obj && typeof obj === "object" && !Array.isArray(obj) && (obj.ClassName || obj.className);

    const serializeItem = (item) => {
      if (!isInstanceObj(item)) return "";
      const className = String(item.ClassName || item.className);
      if (className === "Terrain" || className === "Camera") return "";

      const name = item.Name || item.name || className;
      const ref = getRef();
      let xmlProps = `<string name="Name">${esc(name)}</string>`;

      const isBasePart = ["Part", "SpawnLocation", "WedgePart", "CornerWedgePart", "TrussPart", "Seat", "VehicleSeat"].includes(className);

      if (isBasePart) {
        xmlProps += `<bool name="Anchored">${item.Anchored !== false}</bool>`;
        xmlProps += `<bool name="CanCollide">${item.CanCollide !== false}</bool>`;
        xmlProps += `<bool name="CastShadow">${item.CastShadow !== false}</bool>`;
        xmlProps += `<float name="Transparency">${num(item.Transparency, 0)}</float>`;
        xmlProps += `<float name="Reflectance">${num(item.Reflectance, 0)}</float>`;
        xmlProps += `<token name="Material">${matTokens[item.Material] || 272}</token>`;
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
        xmlProps += formatVector3("size", item.Size, 4, 1, 2);
        xmlProps += formatCFrame(item.CFrame);
        xmlProps += `<Color3uint8 name="Color3uint8">${formatColorUint8(item.Color)}</Color3uint8>`;
        if (className === "SpawnLocation") {
          xmlProps += `<bool name="Enabled">${item.Enabled !== false}</bool>`;
          xmlProps += `<int name="Duration">${num(item.Duration, 0)}</int>`;
        }
      } else if (className === "Script" || className === "LocalScript" || className === "ModuleScript") {
        xmlProps += `<ProtectedString name="Source">${esc(item.Source || "")}</ProtectedString>`;
        if (className !== "ModuleScript") {
          xmlProps += `<bool name="Disabled">${item.Disabled === true}</bool>`;
        }
      } else if (className === "Decal" || className === "Texture") {
        const tex = String(item.Texture || "");
        const url = tex.match(/^\d+$/) ? `rbxassetid://${tex}` : tex;
        xmlProps += `<Content name="Texture"><url>${esc(url)}</url></Content>`;
        xmlProps += `<token name="Face">${num(item.Face, 1)}</token>`;
        xmlProps += `<float name="Transparency">${num(item.Transparency, 0)}</float>`;
      } else if (className === "SpecialMesh") {
        xmlProps += `<Content name="MeshId"><url>${esc(item.MeshId || "")}</url></Content>`;
        xmlProps += `<Content name="TextureId"><url>${esc(item.TextureId || "")}</url></Content>`;
        xmlProps += formatVector3("Scale", item.Scale, 1, 1, 1);
      } else if (className === "PointLight" || className === "SpotLight" || className === "SurfaceLight") {
        xmlProps += `<float name="Brightness">${num(item.Brightness, 1)}</float>`;
        xmlProps += `<float name="Range">${num(item.Range, 16)}</float>`;
        xmlProps += formatColor3("Color", item.Color);
        xmlProps += `<bool name="Enabled">${item.Enabled !== false}</bool>`;
      }

      let childrenXml = "";
      const children = Array.isArray(item.Children) ? item.Children : [];
      for (const child of children) {
        childrenXml += serializeItem(child);
      }

      return `<Item class="${esc(className)}" referent="${ref}"><Properties>${xmlProps}</Properties>${childrenXml}</Item>`;
    };

    const extractList = (node) => {
      if (Array.isArray(node)) return node;
      if (node && typeof node === "object" && Array.isArray(node.Children)) return node.Children;
      return [];
    };

    const wsList = extractList(mapData.Workspace || mapData.workspace || mapData.Itens || (Array.isArray(mapData) ? mapData : []));
    const lightList = extractList(mapData.Lighting || mapData.lighting);

    let wsChildren = "";
    let wsCount = 0;
    for (const item of wsList) {
      const s = serializeItem(item);
      if (s) { wsChildren += s; wsCount++; }
    }

    let lightChildren = "";
    let lightCount = 0;
    for (const lItem of lightList) {
      const s = serializeItem(lItem);
      if (s) { lightChildren += s; lightCount++; }
    }

    const xml = `<?xml version="1.0" encoding="utf-8"?>
<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">
  <External>null</External>
  <External>nil</External>
  <Item class="Workspace" referent="RBX0">
    <Properties>
      <string name="Name">Workspace</string>
      <bool name="FilteringEnabled">true</bool>
    </Properties>
    ${wsChildren}
  </Item>
  <Item class="Lighting" referent="RBX1">
    <Properties>
      <string name="Name">Lighting</string>
    </Properties>
    ${lightChildren}
  </Item>
</roblox>`;

    const xmlBuffer = Buffer.from(xml, "utf-8");
    const robloxUrl = `https://apis.roblox.com/universes/v1/${universeId}/places/${placeId}/versions?versionType=Published`;

    const rbxRes = await fetch(robloxUrl, {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "Content-Type": "application/xml",
        "Content-Length": String(xmlBuffer.byteLength)
      },
      body: xmlBuffer
    });

    const resText = await rbxRes.text();

    if (!rbxRes.ok) {
      return res.status(500).json({
        sucesso: false,
        erro: `Roblox Open Cloud HTTP ${rbxRes.status}: ${resText}`,
        debug: {
          mapKeys: Object.keys(mapData || {}),
          wsCount,
          lightCount,
          xmlBytes: xmlBuffer.byteLength,
          xmlPreview: xml.slice(0, 700)
        }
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
