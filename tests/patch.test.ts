import { findVar, Navigation } from "@decky/ui";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import contextMenuPatch from "../src/patch";

vi.mock("@decky/ui", async () => ({
  ...(await import("@decky/ui/dist/utils/patcher")),
  findVar: vi.fn(),
  findInTree: vi.fn(),
  findInReactTree: (node: any, matches: (item: any) => boolean) =>
    Array.isArray(node) ? node.find(matches) : matches(node.props),
  MenuItem: "MenuItem",
  Navigation: { Navigate: vi.fn() },
}));

describe("library context menu", () => {
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "debug").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("skips unavailable or incompatible menus", () => {
    vi.mocked(findVar).mockReturnValueOnce(undefined).mockReturnValueOnce({ prototype: {} });
    expect(contextMenuPatch()).toBeUndefined();
    expect(contextMenuPatch()).toBeUndefined();
  });

  it("isolates lookup failures from startup", () => {
    vi.mocked(findVar).mockImplementationOnce(() => {
      throw new Error("missing module");
    });
    expect(contextMenuPatch()).toBeUndefined();
  });

  it("injects once before Properties and removes nested patches on unload", () => {
    vi.stubGlobal("window", { SP_REACT: { createElement: (_: unknown, props: any) => ({ key: props.key, props }) } });
    const items = [
      { key: "launch", props: { onSelected: () => "launchSource" } },
      { key: "properties", props: { onSelected: () => "AppProperties" } },
    ];
    class Inner {
      render() {
        return { props: { children: [items] } };
      }
      shouldComponentUpdate(_props: unknown) {
        return true;
      }
    }
    const component = { _owner: { pendingProps: { overview: { appid: 42 } } }, type: () => ({ type: Inner }) };
    class Menu {
      AddToNewCollection() {}
      AddToFavorites() {}
      BuildManageSubmenu() {}
      render() {
        return component;
      }
    }
    vi.mocked(findVar).mockImplementationOnce((filter) => [undefined, Inner, Menu].find((value) => filter(value)));
    const original = [
      Menu.prototype.render,
      component.type,
      Inner.prototype.render,
      Inner.prototype.shouldComponentUpdate,
    ];
    const patch = contextMenuPatch();
    new Menu().render().type();
    const inner = new Inner();
    inner.render();
    expect(inner.shouldComponentUpdate({ children: items })).toBe(true);
    expect(items.map((item) => item.key)).toEqual(["launch", "cheat-deck", "properties"]);
    items[1].props.onSelected();
    expect(Navigation.Navigate).toHaveBeenCalledWith("/cheatdeck/42");
    expect(inner.shouldComponentUpdate(null)).toBe(true);
    patch?.unpatch();
    expect([
      Menu.prototype.render,
      component.type,
      Inner.prototype.render,
      Inner.prototype.shouldComponentUpdate,
    ]).toEqual(original);
  });
});
