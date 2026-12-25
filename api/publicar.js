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

    if (!raw || typeof raw !== "object") {
      return res.status(400).json({ sucesso: false, erro: "Body vazio ou inválido." });
    }

    const universeId = String(raw.universeId || raw.UniverseId || "").trim();
    const placeId = String(raw.placeId || raw.PlaceId || "").trim();
    const apiKey = String(raw.apiKey || raw.ApiKey || raw.apikey || "").trim();
    const mapData = raw.dadosMapa || raw.mapData || raw.Servicos || raw;

    if (!universeId || !placeId || !apiKey) {
      return res.status(400).json({
        sucesso: false,
        erro: "Parâmetros ausentes: universeId, placeId e apiKey são obrigatórios.",
        _chaves: Object.keys(raw)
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

    // CORREÇÃO 1: força byte superior FF (unsigned) sempre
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
      if (Array.isArray(v)) {
        x = v[0] !== undefined ? v[0] : defX;
        y = v[1] !== undefined ? v[1] : defY;
        z = v[2] !== undefined ? v[2] : defZ;
      } else if (v && typeof v === "object") {
        x = v.X !== undefined ? v.X : (v.x !== undefined ? v.x : defX);
        y = v.Y !== undefined ? v.Y : (v.y !== undefined ? v.y : defY);
        z = v.Z !== undefined ? v.Z : (v.z !== undefined ? v.z : defZ);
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
        if (Array.isArray(cf.Componentes) && cf.Componentes.length >= 12) {
          [x, y, z, r00, r01, r02, r10, r11, r12, r20, r21, r22] = cf.Componentes;
        } else {
          x = cf.X || cf.x || 0;
          y = cf.Y || cf.y || 0;
          z = cf.Z || cf.z || 0;
        }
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

    // ============================================================
    // ADAPTADOR — aceita formato PT e EN
    // ============================================================
    const getClassName = (o) => o.ClassName || o.className || o.Classe || o.classe || "";
    const getName = (o) => o.Name || o.name || o.Nome || o.nome || "";

    const getChildren = (o) => {
      if (Array.isArray(o.Children)) return o.Children;
      if (Array.isArray(o.Filhos)) return o.Filhos;
      if (Array.isArray(o.children)) return o.children;
      return [];
    };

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

    const isInstanceObj = (obj) =>
      obj && typeof obj === "object" && !Array.isArray(obj) &&
      (obj.ClassName || obj.className || obj.Classe || obj.classe);

    // ============================================================
    // SERIALIZA ITEM
    // ============================================================
    const serializeItem = (item) => {
      if (!isInstanceObj(item)) return "";

      const className = String(getClassName(item));
      if (className === "Terrain" || className === "Camera") return "";

      const name = getName(item) || className;
      const ref = getRef();
      let xmlProps = `<string name="Name">${esc(name)}</string>`;

      const isBasePart = [
        "Part", "SpawnLocation", "WedgePart", "CornerWedgePart",
        "TrussPart", "Seat", "VehicleSeat", "MeshPart"
      ].includes(className);

      if (isBasePart) {
        const anchored = getProp(item, "Anchored");
        const canCollide = getProp(item, "CanCollide");
        const castShadow = getProp(item, "CastShadow");
        const transparency = getProp(item, "Transparency");
        const reflectance = getProp(item, "Reflectance");
        const material = getProp(item, "Material");
        const size = getProp(item, "Size");
        const cframe = getProp(item, "CFrame");
        const color = getProp(item, "Color");

        xmlProps += `<bool name="Anchored">${anchored !== false && anchored !== "false"}</bool>`;
        xmlProps += `<bool name="CanCollide">${canCollide !== false}</bool>`;
        xmlProps += `<bool name="CastShadow">${castShadow !== false}</bool>`;
        xmlProps += `<float name="Transparency">${num(transparency, 0)}</float>`;
        xmlProps += `<float name="Reflectance">${num(reflectance, 0)}</float>`;

        let matVal = 272;
        if (typeof material === "number") matVal = material;
        else if (typeof material === "string" && matTokens[material]) matVal = matTokens[material];
        xmlProps += `<token name="Material">${matVal}</token>`;

        xmlProps += `<token name="TopSurface">0</token>`;
        xmlProps += `<token name="BottomSurface">0</token>`;
        xmlProps += `<token name="FrontSurface">0</token>`;
        xmlProps += `<token name="BackSurface">0</token>`;
        xmlProps += `<token name="LeftSurface">0</token>`;
        xmlProps += `<token name="RightSurface">0</token>`;

        if (className === "Part") {
          const shape = getProp(item, "Shape");
          let sVal = 1;
          if (typeof shape === "number") sVal = shape;
          else if (typeof shape === "string" && shapeTokens[shape] !== undefined) sVal = shapeTokens[shape];
          xmlProps += `<token name="shape">${sVal}</token>`;
        }

        xmlProps += formatVector3("size", size, 4, 1, 2);
        xmlProps += formatCFrame(cframe);
        xmlProps += `<Color3uint8 name="Color3uint8">${formatColorUint8(color)}</Color3uint8>`;

        if (className === "SpawnLocation") {
          xmlProps += `<bool name="Enabled">${getProp(item, "Enabled") !== false}</bool>`;
          xmlProps += `<int name="Duration">${num(getProp(item, "Duration"), 0)}</int>`;
        }
      } else if (className === "Script" || className === "LocalScript" || className === "ModuleScript") {
        const source = getProp(item, "Source");
        xmlProps += `<ProtectedString name="Source">${esc(source || "")}</ProtectedString>`;
        if (className !== "ModuleScript") {
          xmlProps += `<bool name="Disabled">${getProp(item, "Disabled") === true}</bool>`;
        }
      } else if (className === "Decal" || className === "Texture") {
        const tex = String(getProp(item, "Texture") || "");
        const url = tex.match(/^\d+$/) ? `rbxassetid://${tex}` : tex;
        xmlProps += `<Content name="Texture"><url>${esc(url)}</url></Content>`;
        xmlProps += `<token name="Face">${num(getProp(item, "Face"), 1)}</token>`;
        xmlProps += `<float name="Transparency">${num(getProp(item, "Transparency"), 0)}</float>`;
      } else if (className === "SpecialMesh") {
        xmlProps += `<Content name="MeshId"><url>${esc(getProp(item, "MeshId") || "")}</url></Content>`;
        xmlProps += `<Content name="TextureId"><url>${esc(getProp(item, "TextureId") || "")}</url></Content>`;
        xmlProps += formatVector3("Scale", getProp(item, "Scale"), 1, 1, 1);
      } else if (className === "PointLight" || className === "SpotLight" || className === "SurfaceLight") {
        xmlProps += `<float name="Brightness">${num(getProp(item, "Brightness"), 1)}</float>`;
        xmlProps += `<float name="Range">${num(getProp(item, "Range"), 16)}</float>`;
        xmlProps += formatColor3("Color", getProp(item, "Color"));
        xmlProps += `<bool name="Enabled">${getProp(item, "Enabled") !== false}</bool>`;
      } else if (className === "Sky") {
        for (const tex of ["SkyboxBk", "SkyboxDn", "SkyboxFt", "SkyboxLf", "SkyboxRt", "SkyboxUp", "SunTextureId", "MoonTextureId"]) {
          const v = getProp(item, tex);
          if (v) xmlProps += `<Content name="${tex}"><url>${esc(v)}</url></Content>`;
        }
        xmlProps += `<bool name="CelestialBodiesShown">${getProp(item, "CelestialBodiesShown") !== false}</bool>`;
        xmlProps += `<int name="StarCount">${num(getProp(item, "StarCount"), 3000)}</int>`;
        xmlProps += `<float name="SunAngularSize">${num(getProp(item, "SunAngularSize"), 21)}</float>`;
        xmlProps += `<float name="MoonAngularSize">${num(getProp(item, "MoonAngularSize"), 11)}</float>`;
      } else if (className === "Atmosphere") {
        xmlProps += `<float name="Density">${num(getProp(item, "Density"), 0.3)}</float>`;
        xmlProps += `<float name="Haze">${num(getProp(item, "Haze"), 1.5)}</float>`;
        xmlProps += `<float name="Glare">${num(getProp(item, "Glare"), 0.2)}</float>`;
        xmlProps += `<float name="Offset">${num(getProp(item, "Offset"), 0.25)}</float>`;
        xmlProps += `<float name="StartDistance">${num(getProp(item, "StartDistance"), 0)}</float>`;
        xmlProps += formatColor3("Color", getProp(item, "Color"));
        xmlProps += formatColor3("Decay", getProp(item, "Decay"));
      } else if (className === "BloomEffect" || className === "ColorCorrectionEffect" || className === "SunRaysEffect" || className === "DepthOfFieldEffect") {
        xmlProps += `<bool name="Enabled">${getProp(item, "Enabled") !== false}</bool>`;
        const intensity = getProp(item, "Intensity");
        if (intensity !== undefined) xmlProps += `<float name="Intensity">${num(intensity, 1)}</float>`;
        const size = getProp(item, "Size");
        if (size !== undefined) xmlProps += `<float name="Size">${num(size, 24)}</float>`;
        const threshold = getProp(item, "Threshold");
        if (threshold !== undefined) xmlProps += `<float name="Threshold">${num(threshold, 0.8)}</float>`;
      } else if (className === "UICorner") {
        const radius = getProp(item, "CornerRadius");
        xmlProps += `<UDim name="CornerRadius"><S>${num(radius, 0)}</S><O>0</O></UDim>`;
      }

      let childrenXml = "";
      for (const child of getChildren(item)) {
        childrenXml += serializeItem(child);
      }

      return `<Item class="${esc(className)}" referent="${ref}"><Properties>${xmlProps}</Properties>${childrenXml}</Item>`;
    };

    const extractList = (node) => {
      if (!node) return [];
      if (Array.isArray(node)) return node;
      if (Array.isArray(node.Children)) return node.Children;
      if (Array.isArray(node.Filhos)) return node.Filhos;
      if (Array.isArray(node.children)) return node.children;
      return [];
    };

    // ============================================================
    // PEGA DADOS DO MAPA
    // ============================================================
    const ws = mapData.Workspace || mapData.workspace || mapData;
    const wsList = extractList(ws);

    const lighting = mapData.Lighting || mapData.lighting || {};
    const lightList = extractList(lighting);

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

    // Fallback Baseplate se workspace vazio
    if (wsCount === 0) {
      wsChildren += `<Item class="Part" referent="${getRef()}">
        <Properties>
          <string name="Name">Baseplate</string>
          <bool name="Anchored">true</bool>
          <bool name="CanCollide">true</bool>
          <bool name="CastShadow">true</bool>
          <float name="Transparency">0</float>
          <float name="Reflectance">0</float>
          <token name="Material">816</token>
          <token name="TopSurface">0</token>
          <token name="BottomSurface">0</token>
          <token name="FrontSurface">0</token>
          <token name="BackSurface">0</token>
          <token name="LeftSurface">0</token>
          <token name="RightSurface">0</token>
          <token name="shape">1</token>
          <Vector3 name="size"><X>512</X><Y>20</Y><Z>512</Z></Vector3>
          <CoordinateFrame name="CFrame">
            <X>0</X><Y>-10</Y><Z>0</Z>
            <R00>1</R00><R01>0</R01><R02>0</R02>
            <R10>0</R10><R11>1</R11><R12>0</R12>
            <R20>0</R20><R21>0</R21><R22>1</R22>
          </CoordinateFrame>
          <Color3uint8 name="Color3uint8">4288914085</Color3uint8>
        </Properties>
      </Item>`;
      wsCount++;
    }

    // ============================================================
    // XML FINAL (CORREÇÃO 2: sem FilteringEnabled)
    // ============================================================
    const xml = `<?xml version="1.0" encoding="utf-8"?>
<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">
  <External>null</External>
  <External>nil</External>
  <Item class="Workspace" referent="RBX0">
    <Properties>
      <string name="Name">Workspace</string>
    </Properties>
    ${wsChildren}
  </Item>
  <Item class="Lighting" referent="RBX1">
    <Properties>
      <string name="Name">Lighting</string>
    </Properties>
    ${lightChildren}
  </Item>
  <Item class="ReplicatedStorage" referent="RBX2"><Properties><string name="Name">ReplicatedStorage</string></Properties></Item>
  <Item class="ServerScriptService" referent="RBX3"><Properties><string name="Name">ServerScriptService</string></Properties></Item>
  <Item class="ServerStorage" referent="RBX4"><Properties><string name="Name">ServerStorage</string></Properties></Item>
  <Item class="StarterGui" referent="RBX5"><Properties><string name="Name">StarterGui</string></Properties></Item>
  <Item class="StarterPack" referent="RBX6"><Properties><string name="Name">StarterPack</string></Properties></Item>
  <Item class="StarterPlayer" referent="RBX7"><Properties><string name="Name">StarterPlayer</string></Properties></Item>
  <Item class="Teams" referent="RBX8"><Properties><string name="Name">Teams</string></Properties></Item>
</roblox>`;

    // ============================================================
    // ENVIO (CORREÇÃO 3: sem Content-Length manual)
    // ============================================================
    const xmlBuffer = Buffer.from(xml, "utf-8");
    const robloxUrl = `https://apis.roblox.com/universes/v1/${universeId}/places/${placeId}/versions?versionType=Published`;

    const rbxRes = await fetch(robloxUrl, {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "Content-Type": "application/xml"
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
          xmlPreview: xml.slice(0, 2000)
        }
      });
    }

    return res.status(200).json({
      sucesso: true,
      mensagem: "Mapa publicado com sucesso no Roblox!",
      wsCount,
      lightCount,
      xmlBytes: xmlBuffer.byteLength,
      respostaRoblox: resText
    });
  } catch (err) {
    return res.status(500).json({ sucesso: false, erro: err.message });
  }
}
