// RunStageList — the Run diagram as a list on phones.
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { RunStageList, stageListNodes, stageSummary } from "../../../src/ui/execute/RunStageList.jsx";

const nodes = [
  { id: "n3", type: "activity", label: "Visit Elf", x: 600, y: 0, refId: "c1", liveData: { busyCount: 2, idleCount: 0, capacity: 2 } },
  { id: "n1", type: "source", label: "Child Arrives", x: 0, y: 0, liveData: { arrived: 11 } },
  { id: "n2", type: "queue", label: "Grotto Queue", x: 300, y: 0, refId: "q1", liveData: { depth: 3, capacity: null } },
  { id: "n4", type: "sink", label: "Photo Done", x: 900, y: 0, liveData: { served: 6, reneged: 1, balked: 0 } },
  { id: "card", type: "activity", label: "A section card", x: 100, y: 0, virtual: true },
  { id: "tank", type: "container", label: "Bikes", x: 1200, y: 0, liveData: { level: 4, capacity: 15 } },
];

describe("RunStageList", () => {
  test("lists stages in flow order and leaves out section cards", () => {
    expect(stageListNodes(nodes).map(n => n.label)).toEqual(["Child Arrives", "Grotto Queue", "Visit Elf", "Photo Done", "Bikes"]);
  });

  test("each stage gets one line of live numbers, and none before the run starts", () => {
    const byLabel = Object.fromEntries(nodes.map(n => [n.label, n]));
    expect(stageSummary(byLabel["Child Arrives"]).text).toBe("11 arrived");
    expect(stageSummary(byLabel["Grotto Queue"])).toEqual({ text: "3 waiting", active: true });
    expect(stageSummary(byLabel["Visit Elf"]).text).toBe("2 busy, 0 idle");
    expect(stageSummary(byLabel["Photo Done"]).text).toBe("6 served, 1 left");
    expect(stageSummary(byLabel["Bikes"]).text).toBe("4 of 15");
    expect(stageSummary({ type: "queue", label: "Q", liveData: null })).toBeNull();
  });

  test("tapping a stage reports it", () => {
    const onSelect = vi.fn();
    render(<RunStageList nodes={nodes} onSelect={onSelect} />);
    const list = screen.getByRole("list", { name: "Run stages" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(5);
    fireEvent.click(within(list).getByRole("button", { name: /Grotto Queue/ }));
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: "n2" }));
  });
});
