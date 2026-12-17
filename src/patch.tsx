/**
 * Credit: decky-steamgriddb
 * https://github.com/SteamGridDB/decky-steamgriddb/blob/main/src/patches/contextMenuPatch.tsx
 */

import { afterPatch, findInReactTree, findInTree, findVar, MenuItem, Navigation, type Patch } from "@decky/ui";

// Always add before "Properties..."
const spliceArtworkItem = (children: any[], appid: number) => {
  const propertiesMenuItemIdx = children.findIndex((item) =>
    findInReactTree(item, (x) => x?.onSelected?.toString().includes("AppProperties")),
  );
  // Submenus (e.g. "Manage") have no "Properties...", so leave them alone.
  if (propertiesMenuItemIdx === -1) return;
  children.splice(
    propertiesMenuItemIdx,
    0,
    <MenuItem
      key="cheat-deck"
      onSelected={() => {
        Navigation.Navigate(`/cheatdeck/${appid}`);
      }}
    >
      CheatDeck
    </MenuItem>,
  );
};

// Check if correct menu by looking at the code of the onSelected function
// Should be enough to ignore the screenshots and other menus.
const isOpeningAppContextMenu = (items: any[]) => {
  if (!items?.length) {
    return false;
  }
  return !!findInReactTree(items, (x) => x?.props?.onSelected?.toString().includes("launchSource"));
};

const patchMenuItems = (menuItems: any[], appid: number) => {
  let updatedAppid: number = appid;
  // find the first menu component that has the correct appid, sometimes the one passed is cached from another context menu
  const parentOverview = menuItems.find(
    (x: any) => x?._owner?.pendingProps?.overview?.appid && x._owner.pendingProps.overview.appid !== appid,
  );
  // if found then use that appid
  if (parentOverview) {
    updatedAppid = parentOverview._owner.pendingProps.overview.appid;
  }
  // Oct 2025 client
  if (updatedAppid === appid) {
    const foundApp = findInTree(menuItems, (x) => x?.app?.appid, { walkable: ["props", "children"] });
    if (foundApp) {
      updatedAppid = foundApp.app.appid;
    }
  }
  spliceArtworkItem(menuItems, updatedAppid);
};

const contextMenuPatch = () => {
  const patches: Patch[] = [];
  const unpatch = () => {
    for (const patch of patches.splice(0).reverse()) {
      try {
        patch.unpatch();
      } catch (error) {
        console.warn("[CheatDeck] Failed to remove menu patch", error);
      }
    }
  };

  const hook = (target: any, key: string, handler: (args: any[], result: any) => void) => {
    patches.push(
      afterPatch(target, key, (args, result) => {
        try {
          handler(args, result);
        } catch (error) {
          console.warn("[CheatDeck] Skipping incompatible menu", error);
        }
        return result;
      }),
    );
  };

  try {
    const menu = findVar(
      (variable) =>
        variable?.prototype?.AddToNewCollection &&
        variable.prototype.AddToFavorites &&
        variable.prototype.BuildManageSubmenu,
    );
    if (typeof menu?.prototype?.render !== "function") {
      console.warn("[CheatDeck] Library context menu unavailable");
      return;
    }

    let typePatched = false;
    let innerPatched = false;
    let appid: number | undefined;
    const updateItems = (items: any) => {
      if (!Array.isArray(items) || !appid) return;
      const index = items.findIndex((item) => item?.key === "cheat-deck");
      if (index !== -1) items.splice(index, 1);
      patchMenuItems(items, appid);
    };

    hook(menu.prototype, "render", (_, component) => {
      const children = component?.props?.children;
      appid = component?._owner?.pendingProps?.overview?.appid;
      if (!appid && children) {
        appid = findInTree(children, (x) => x?.app?.appid, { walkable: ["props", "children"] })?.app?.appid;
      }
      if (typePatched) {
        updateItems(children);
        return;
      }
      if (typeof component?.type !== "function") return;

      hook(component, "type", (_, result) => {
        const prototype = result?.type?.prototype;
        if (innerPatched || typeof prototype?.render !== "function") return;
        hook(prototype, "render", (_, rendered) => {
          const items = rendered?.props?.children?.[0];
          if (Array.isArray(items) && isOpeningAppContextMenu(items)) updateItems(items);
        });
        innerPatched = true;
        if (typeof prototype.shouldComponentUpdate === "function") {
          hook(prototype, "shouldComponentUpdate", ([nextProps], shouldUpdate) => {
            if (shouldUpdate === true) updateItems(nextProps?.children);
          });
        }
      });
      typePatched = true;
    });
    return { unpatch };
  } catch (error) {
    unpatch();
    console.warn("[CheatDeck] Could not install context menu patch", error);
    return;
  }
};

export default contextMenuPatch;
