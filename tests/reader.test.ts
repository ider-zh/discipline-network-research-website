// @vitest-environment jsdom
import { mount, flushPromises } from "@vue/test-utils";
import { createMemoryHistory, createRouter } from "vue-router";
import { expect, it, vi } from "vitest";
import Reader from "../src/atlas/Reader.vue";
import { metrics } from "../src/atlas/catalog";
import { style, type Series } from "../src/atlas/series";

const { read } = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("../src/atlas/series", async (original) => ({
  ...(await original<typeof import("../src/atlas/series")>()),
  getIndex: async () => ({ layers: { c0: [{ label: 0, name: "Biology", id: "C0" }] } }),
  collect: read,
}));

function sample(x: number): Series[] {
  const values = Array(127).fill(x);
  return [{ n: -1, key: "nodes", source: values, values, styles: style(-1), status: [], context: {} }];
}

it("keeps the last complete chart during updates and retries, ignoring superseded reads", async () => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:lang/charts/openalex/:metric", component: Reader }, { path: "/:lang/datasets/:pathMatch(.*)*", component: Reader }],
  });
  await router.push("/en/charts/openalex/works");
  let finish!: (value: Series[]) => void;
  const pending = () => new Promise<Series[]>((resolve) => { finish = resolve; });
  read.mockImplementationOnce(pending);
  const wrapper = mount(Reader, {
    props: { metric: metrics.find((item) => item.id === "works")!, lang: "en" },
    global: { plugins: [router], stubs: { Trend: true, V2Formula: true } },
  });
  await flushPromises();
  expect(wrapper.find(".skeleton").exists()).toBe(true);
  finish(sample(100));
  await flushPromises();
  const plot = wrapper.get(".sheet").element;
  const value = () => wrapper.get(".rank b").text();
  const [xpac, books] = wrapper.findAll(".controls input");
  read.mockImplementationOnce(pending).mockResolvedValueOnce(sample(50));
  await xpac.setValue(false);
  await flushPromises();
  expect(wrapper.get(".sheet").element).toBe(plot);
  expect(wrapper.get(".sheet").classes()).toContain("stale");
  expect(value()).toBe("100");
  await books.setValue(true);
  await flushPromises();
  finish(sample(75));
  await flushPromises();
  expect(value()).toBe("50");
  expect(wrapper.get(".sheet").classes()).not.toContain("stale");
  read.mockRejectedValueOnce(new Error("Unavailable")).mockResolvedValueOnce(sample(35));
  await xpac.setValue(true);
  await flushPromises();
  expect(value()).toBe("50");
  await wrapper.get("[role=alert] button").trigger("click");
  await flushPromises();
  expect(value()).toBe("35");
  expect(wrapper.get(".sheet").element).toBe(plot);
  wrapper.unmount();
});
