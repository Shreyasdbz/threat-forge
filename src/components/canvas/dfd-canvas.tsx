import {
	Background,
	BackgroundVariant,
	type Connection,
	ControlButton,
	Controls,
	type HandleType,
	MiniMap,
	type OnConnectStart,
	type OnEdgesChange,
	type OnNodeDrag,
	type OnNodesChange,
	ReactFlow,
	SelectionMode,
	useReactFlow,
	useReactFlowStoreApi,
	type Viewport,
} from "@xyflow/react";
import { showInspector } from "@/lib/show-inspector";
import "@xyflow/react/dist/style.css";
import { Layers3, Lock, LockOpen, Map as MapIcon } from "lucide-react";
import {
	type KeyboardEvent,
	useCallback,
	useEffect,
	useEffectEvent,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { Button } from "@/components/ui/button";
import { relationshipEdges } from "@/lib/canvas-projection";
import { isTauri } from "@/lib/platform";
import { requestGraphDeletion } from "@/lib/request-graph-deletion";
import { useCanvasInstanceStore } from "@/stores/canvas-instance-store";
import type { DfdEdge, DfdNode } from "@/stores/canvas-store";
import { useCanvasStore } from "@/stores/canvas-store";
import { reconcileBoundaryMembership } from "@/stores/canvas-store-factory";
import { useDocumentRegistry } from "@/stores/document-registry";
import { useHistoryStore } from "@/stores/history-store";
import { useModelStore } from "@/stores/model-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useUiStore } from "@/stores/ui-store";
import { buildEdgeMenuItems, buildNodeMenuItems, CanvasContextMenu } from "./canvas-context-menu";
import { DataFlowEdge } from "./edges/data-flow-edge";
import { RelationshipEdge } from "./edges/relationship-edge";
import { ArchitectureGroupNode } from "./nodes/architecture-group-node";
import { DfdElementNode } from "./nodes/dfd-element-node";
import { TextAnnotationNode } from "./nodes/text-annotation-node";
import { TrustBoundaryNode } from "./nodes/trust-boundary-node";

// Fitting never enlarges past 100%, so a small diagram opens at its real size.
const fitOptions = { minZoom: 0, maxZoom: 1, padding: "4.54545454545455%" as const };

const nodeTypes = {
	architectureGroup: ArchitectureGroupNode,
	dfdElement: DfdElementNode,
	textAnnotation: TextAnnotationNode,
	trustBoundary: TrustBoundaryNode,
};

const edgeTypes = {
	dataFlow: DataFlowEdge,
	relationship: RelationshipEdge,
};

const defaultEdgeOptions = {
	type: "dataFlow",
	markerEnd: {
		type: "arrowclosed" as const,
		width: 16,
		height: 16,
	},
};

function sameViewport(a: Viewport | null, b: Viewport) {
	return a !== null && a.x === b.x && a.y === b.y && a.zoom === b.zoom;
}

function shouldKeepNativeContextMenu(target: EventTarget) {
	return (
		target instanceof Element &&
		(target.closest("input, textarea, select") != null ||
			(target instanceof HTMLElement && target.isContentEditable))
	);
}

const controlLabels = {
	"controls.zoomIn.ariaLabel": "Zoom in",
	"controls.zoomOut.ariaLabel": "Zoom out",
	"controls.fitView.ariaLabel": "Fit view",
};

/** Trust boundaries and architecture groups have no menu and take no connectors. */
function hasMenu(node: DfdNode) {
	return !node.data.isBoundary && node.type !== "architectureGroup";
}

export function DfdCanvas() {
	const nodes = useCanvasStore((s) => s.nodes);
	const edges = useCanvasStore((s) => s.edges);
	const onNodesChange = useCanvasStore((s) => s.onNodesChange);
	const keyboardEvent = useRef<KeyboardEvent | null>(null);
	const handleNodesChange = useCallback<OnNodesChange<DfdNode>>(
		(changes) => onNodesChange(changes.toArray(), keyboardEvent.current?.nativeEvent),
		[onNodesChange],
	);
	const onEdgesChange = useCanvasStore((s) => s.onEdgesChange);
	const handleEdgesChange = useCallback<OnEdgesChange<DfdEdge>>(
		(changes) => onEdgesChange(changes.toArray()),
		[onEdgesChange],
	);
	const setViewport = useCanvasStore((s) => s.setViewport);
	const addElement = useCanvasStore((s) => s.addElement);
	const addDataFlow = useCanvasStore((s) => s.addDataFlow);
	const addTrustBoundary = useCanvasStore((s) => s.addTrustBoundary);
	const duplicateElement = useCanvasStore((s) => s.duplicateElement);
	const reverseEdge = useCanvasStore((s) => s.reverseEdge);
	const reconnectEdge = useCanvasStore((s) => s.reconnectEdge);
	const syncFromModel = useCanvasStore((s) => s.syncFromModel);
	const model = useModelStore((s) => s.model);
	const canvasEdges = useMemo(
		() => [...edges, ...(model?.relationships?.length ? relationshipEdges(model) : [])],
		[edges, model],
	);
	const groups = model?.groups ?? [];
	const layerCount = model?.layers?.length ?? 0;
	// Which document is active. A change is a tab switch (or a New/Open/Import/template, which now
	// activate a new tab), and drives the once-per-activation viewport decision below (#54 step 7).
	const activeDocumentId = useDocumentRegistry((s) => s.activeDocumentId);
	const {
		screenToFlowPosition,
		setViewport: setReactFlowViewport,
		getViewport: getReactFlowViewport,
		fitView: fitViewFn,
		zoomIn: zoomInFn,
		zoomOut: zoomOutFn,
	} = useReactFlow();

	const { optionsStore, viewportStore } = useReactFlowStoreApi();
	const canvasLocked = useUiStore((s) => s.canvasLocked);

	// panBy is not exposed by useReactFlow in this version — implement via viewport manipulation
	const panByFn = useCallback(
		(delta: { x: number; y: number }) => {
			const vp = getReactFlowViewport();
			setReactFlowViewport({ x: vp.x + delta.x, y: vp.y + delta.y, zoom: vp.zoom });
		},
		[getReactFlowViewport, setReactFlowViewport],
	);

	const canvasRef = useRef<HTMLDivElement>(null);
	const initializingViewport = useRef(false);
	const viewportActivation = useRef(0);
	/** The last viewport set by a refit, which React Flow reports after the fit has settled. */
	const refittedViewport = useRef<Viewport | null>(null);
	const fitDiagram = useCallback(async () => {
		const activation = viewportActivation.current;
		// The pane size React Flow fits to, which can trail the DOM by a frame.
		const { width, height } = viewportStore.getState();
		await fitViewFn(fitOptions);
		if (activation !== viewportActivation.current) return;
		useCanvasStore.setState(({ nodes }) => ({
			fittedView: nodes.length > 0 ? { viewport: getReactFlowViewport(), width, height } : null,
		}));
	}, [fitViewFn, getReactFlowViewport, viewportStore]);

	/** Refits when the canvas size changed since the last fit and the view is still what it set. */
	const refitDiagram = useEffectEvent(async () => {
		const fitted = useCanvasStore.getState().fittedView;
		const { width, height } = viewportStore.getState();
		if (
			initializingViewport.current ||
			!fitted ||
			(fitted.width === width && fitted.height === height) ||
			!sameViewport(fitted.viewport, getReactFlowViewport())
		)
			return;
		await fitDiagram();
		refittedViewport.current = getReactFlowViewport();
	});

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		let frame = 0;
		const observer = new ResizeObserver(() => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(() => void refitDiagram());
		});
		observer.observe(canvas);
		return () => {
			observer.disconnect();
			cancelAnimationFrame(frame);
		};
	}, []);

	// Expose ReactFlow actions to the canvas instance store so keyboard shortcuts and document
	// activation (viewport restore/flush on switch) can drive the mounted instance.
	useEffect(() => {
		useCanvasInstanceStore.getState().setReactFlowActions({
			fitView: () => void fitDiagram(),
			zoomIn: () => zoomInFn(),
			zoomOut: () => zoomOutFn(),
			panBy: (delta) => panByFn(delta),
			setViewport: (viewport) => setReactFlowViewport(viewport),
			getViewport: () => getReactFlowViewport(),
		});
	}, [fitDiagram, zoomInFn, zoomOutFn, panByFn, setReactFlowViewport, getReactFlowViewport]);

	// Context menu state
	const [contextMenu, setContextMenu] = useState<{
		x: number;
		y: number;
		trigger: Element;
		nodeId?: string;
		edgeId?: string;
		/** Whether the menu lists the components `nodeId` can connect to. */
		connecting?: boolean;
	} | null>(null);

	// Track connection source for validation feedback
	const connectingNodeId = useRef<string | null>(null);

	// Whether the viewport decision has already run for the current activation. Reset per activation
	// (below) so it runs once each time a document becomes active, not once per component lifetime.
	const initialSyncDone = useRef(false);
	// The active document this canvas last ran the viewport decision for; a change is a real switch.
	const lastActivatedIdRef = useRef(activeDocumentId);
	const lastProjection = useRef<{ model: typeof model; sync: typeof syncFromModel } | null>(null);
	const pendingLayout = useCanvasStore((s) => s.pendingLayout);

	// React Flow's child effect can consume an empty tab's queued fit as soon as it receives
	// measured nodes. Cancel it before that effect can move the incoming document's viewport.
	useLayoutEffect(() => {
		if (lastActivatedIdRef.current !== activeDocumentId || pendingLayout != null) {
			optionsStore.setState({ fitViewQueued: false });
		}
	}, [activeDocumentId, pendingLayout, optionsStore]);

	// Sync the canvas from the model on every relevant change (edit, new model, file open, tab
	// switch) and, once per activation, decide the incoming viewport after the nodes are synced.
	useEffect(() => {
		// A newly activated document must re-run the viewport decision even if the previous document
		// had already latched it. This closes the hole (#54 step 7) where importing a model with no
		// inline positions kept the latch set and rendered the import at the previous document's
		// pan/zoom — a silent, off-screen visual regression.
		if (lastActivatedIdRef.current !== activeDocumentId) {
			lastActivatedIdRef.current = activeDocumentId;
			initialSyncDone.current = false;
			// Its ids can name other components in this document.
			setContextMenu(null);
		}

		const hadPendingLayout = useCanvasStore.getState().pendingLayout != null;
		// A pending layout means a file/layout was just loaded — reset so we apply its viewport.
		if (hadPendingLayout) initialSyncDone.current = false;

		if (
			hadPendingLayout ||
			lastProjection.current?.model !== model ||
			lastProjection.current?.sync !== syncFromModel
		) {
			syncFromModel();
			lastProjection.current = { model, sync: syncFromModel };
		}

		// Decide the viewport only once per activation, and only after syncFromModel has populated
		// this document's nodes — deciding before the sync would act on the outgoing document's
		// geometry. Property edits re-run this effect with the latch still set and never move the view.
		if (!initialSyncDone.current) {
			initialSyncDone.current = true;
			const activation = ++viewportActivation.current;
			requestAnimationFrame(() => {
				if (activation !== viewportActivation.current) return;
				const { nodes, viewport } = useCanvasStore.getState();
				const isDefaultViewport = viewport.x === 0 && viewport.y === 0 && viewport.zoom === 1;
				const hasSavedViewport = useModelStore.getState().model?.diagrams[0]?.viewport;
				initializingViewport.current = true;
				const initialMove =
					(hadPendingLayout && hasSavedViewport) ||
					(nodes.length > 0 && (hasSavedViewport || !isDefaultViewport))
						? setReactFlowViewport(viewport)
						: fitDiagram();
				void Promise.resolve(initialMove).finally(() => {
					if (activation !== viewportActivation.current) return;
					initializingViewport.current = false;
					// React Flow measures this document's pane after the current frame's callbacks.
					requestAnimationFrame(() => {
						if (activation === viewportActivation.current) void refitDiagram();
					});
				});
			});
		}
	}, [syncFromModel, model, activeDocumentId, setReactFlowViewport, fitDiagram]);

	const onConnect = useCallback(
		(connection: Connection) => {
			if (connection.source && connection.target) {
				addDataFlow(connection.source, connection.target, {
					sourceHandle: connection.sourceHandle ?? undefined,
					targetHandle: connection.targetHandle ?? undefined,
				});
			}
			connectingNodeId.current = null;
		},
		[addDataFlow],
	);

	const onConnectStart: OnConnectStart = useCallback((_event, params) => {
		connectingNodeId.current = params.nodeId ?? null;
		useCanvasInstanceStore.getState().setIsConnecting(true);
		useCanvasInstanceStore.getState().setConnectingHandleType(params.handleType ?? null);
	}, []);

	const onConnectEnd = useCallback(() => {
		connectingNodeId.current = null;
		useCanvasInstanceStore.getState().setIsConnecting(false);
		useCanvasInstanceStore.getState().setConnectingHandleType(null);
	}, []);

	const onReconnect = useCallback(
		(oldEdge: DfdEdge, newConnection: Connection) => {
			reconnectEdge(oldEdge, newConnection);
		},
		[reconnectEdge],
	);

	const onReconnectStart = useCallback(
		(_event: React.MouseEvent, _edge: DfdEdge, handleType: HandleType) => {
			useCanvasInstanceStore.getState().setIsConnecting(true);
			useCanvasInstanceStore.getState().setConnectingHandleType(handleType);
		},
		[],
	);

	const onReconnectEnd = useCallback(
		(_event: MouseEvent | TouchEvent, _edge: DfdEdge, _handleType: HandleType) => {
			useCanvasInstanceStore.getState().setIsConnecting(false);
			useCanvasInstanceStore.getState().setConnectingHandleType(null);
		},
		[],
	);

	/** Validates whether a connection is allowed */
	const isValidConnection = useCallback(
		(connection: Connection | DfdEdge) => {
			if (!connection.source || !connection.target) return false;
			// Reject connections to/from text annotation nodes
			const sourceNode = nodes.find((n) => n.id === connection.source);
			const targetNode = nodes.find((n) => n.id === connection.target);
			if (sourceNode?.type === "textAnnotation" || targetNode?.type === "textAnnotation")
				return false;
			return true;
		},
		[nodes],
	);

	const onDragOver = useCallback((event: React.DragEvent) => {
		event.preventDefault();
		event.dataTransfer.dropEffect = "copy";
	}, []);

	const onDrop = useCallback(
		(event: React.DragEvent) => {
			event.preventDefault();

			// Read type from Zustand store — workaround for WKWebView dataTransfer issues
			// where getData() returns empty for custom MIME types during drop events.
			// Clear immediately after reading to prevent onDragEnd fallback from double-creating.
			const store = useCanvasInstanceStore.getState();
			const draggedType = store.draggedType;
			const draggedSubtype = store.draggedSubtype;
			const draggedIcon = store.draggedIcon;
			const draggedName = store.draggedName;
			store.setDraggedComponent(null);
			if (!draggedType) return;

			// Convert screen coordinates to flow coordinates (accounts for zoom/pan)
			const position = screenToFlowPosition({
				x: event.clientX,
				y: event.clientY,
			});

			if (draggedType === "trust_boundary") {
				addTrustBoundary("New Boundary", position);
			} else {
				const opts =
					draggedSubtype || draggedIcon || draggedName
						? {
								subtype: draggedSubtype ?? undefined,
								icon: draggedIcon ?? undefined,
								name: draggedName ?? undefined,
							}
						: undefined;
				addElement(draggedType, position, opts);
			}
		},
		[addElement, addTrustBoundary, screenToFlowPosition],
	);

	const onPaneClick = useCallback(() => {
		useModelStore.getState().setSelectedElement(null);
		useModelStore.getState().setSelectedEdge(null);
		useModelStore.getState().setSelectedBoundary(null);
		setContextMenu(null);
	}, []);

	const onNodeClick = useCallback((event: React.MouseEvent, node: DfdNode) => {
		if (node.type === "architectureGroup") return;
		// React Flow has already applied Shift-click, including deselection.
		if (!event.shiftKey) {
			if (node.data.isBoundary) useModelStore.getState().setSelectedBoundary(node.id);
			else useModelStore.getState().setSelectedElement(node.id);
		}
		useUiStore.getState().setRightPanelTab("properties");
	}, []);

	const onEdgeClick = useCallback((event: React.MouseEvent, edge: DfdEdge) => {
		if (!event.shiftKey) useModelStore.getState().setSelectedEdge(edge.id);
		useUiStore.getState().setRightPanelTab("properties");
	}, []);

	/** Track Alt+drag state for position swap on drop */
	const altDragRef = useRef<{
		originalId: string;
		cloneId: string;
		startPos: { x: number; y: number };
		/** Model snapshot captured BEFORE the clone was created (clean undo point) */
		preCloneSnapshot: import("@/types/threat-model").ThreatModel;
	} | null>(null);

	/** Alt+Drag to duplicate: create ghost at original position, swap positions on drop */
	const onNodeDragStart = useCallback<OnNodeDrag<DfdNode>>(
		(event, node) => {
			if (event.altKey && !node.data.isBoundary && node.type !== "architectureGroup") {
				const model = useModelStore.getState().model;
				if (!model) return;

				// Capture clean snapshot BEFORE cloning
				const preCloneSnapshot = { ...model };

				// Tell the canvas store to skip its own drag-end history push
				useCanvasInstanceStore.getState().setAltDragActive(true);

				const cloneId = duplicateElement(node.id, {
					offset: { x: 0, y: 0 },
					select: false,
					skipHistory: true,
				});
				if (cloneId) {
					altDragRef.current = {
						originalId: node.id,
						cloneId,
						startPos: { x: node.position.x, y: node.position.y },
						preCloneSnapshot,
					};
				} else {
					useCanvasInstanceStore.getState().setAltDragActive(false);
				}
			}
		},
		[duplicateElement],
	);

	/** On drag stop: if Alt+drag was active, swap positions so original stays and copy moves */
	const onNodeDragStop = useCallback<OnNodeDrag<DfdNode>>((_event, node) => {
		const info = altDragRef.current;
		if (!info) return;

		// Always clear Alt+drag state
		altDragRef.current = null;
		useCanvasInstanceStore.getState().setAltDragActive(false);

		// If drag stopped on a different node (shouldn't happen, but safety), clean up the orphaned clone
		if (node.id !== info.originalId) {
			const store = useCanvasStore.getState();
			const cleanedNodes = store.nodes.filter((n) => n.id !== info.cloneId);
			useCanvasStore.setState({ nodes: cleanedNodes });
			// Revert model to pre-clone state
			useModelStore.setState({ model: info.preCloneSnapshot });
			return;
		}

		const store = useCanvasStore.getState();
		const parent = store.nodes.find((candidate) => candidate.id === node.parentId);
		const dropPos = {
			x: node.position.x + (parent?.position.x ?? 0),
			y: node.position.y + (parent?.position.y ?? 0),
		};

		// Move original back to its starting position, clone to the drop position
		const updatedNodes = store.nodes.map((n) => {
			if (n.id === info.originalId) {
				return { ...n, position: { ...info.startPos } };
			}
			if (n.id === info.cloneId) {
				return { ...n, position: { ...dropPos } };
			}
			return n;
		});
		useCanvasStore.setState({ nodes: updatedNodes });

		// Push the pre-clone snapshot as the single undo point
		useHistoryStore.getState().pushSnapshot(info.preCloneSnapshot);

		// Update model positions for both original (back to start) and clone (at drop)
		const model = useModelStore.getState().model;
		if (model) {
			const updatedElements = model.elements.map((el) => {
				if (el.id === info.originalId) return { ...el, position: { ...info.startPos } };
				if (el.id === info.cloneId) return { ...el, position: { ...dropPos } };
				return el;
			});
			const reconciled = reconcileBoundaryMembership(
				{ ...model, elements: updatedElements },
				updatedNodes,
				new Set([info.cloneId]),
			);
			if (reconciled.nodes !== updatedNodes) useCanvasStore.setState({ nodes: reconciled.nodes });
			useModelStore.setState({
				model: reconciled.model,
				isDirty: true,
			});
		}

		// Select the clone (the "copy" at the drop position)
		store.selectOnly({ nodeId: info.cloneId });
	}, []);

	const onNodeContextMenu = useCallback((event: React.MouseEvent, node: DfdNode) => {
		if (shouldKeepNativeContextMenu(event.target)) return;
		event.preventDefault();
		if (!hasMenu(node)) return;
		setContextMenu({
			x: event.clientX,
			y: event.clientY,
			nodeId: node.id,
			trigger: event.currentTarget,
		});
	}, []);

	const onEdgeContextMenu = useCallback((event: React.MouseEvent, edge: DfdEdge) => {
		if (shouldKeepNativeContextMenu(event.target)) return;
		event.preventDefault();
		setContextMenu({
			x: event.clientX,
			y: event.clientY,
			edgeId: edge.id,
			trigger: event.currentTarget,
		});
	}, []);

	const openMenuByKeyboard = (event: KeyboardEvent) => {
		if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) return;
		const item = event.target;
		if (!(item instanceof Element) || !item.matches(".react-flow__node, .react-flow__edge")) return;
		const id = item.getAttribute("data-id");
		event.preventDefault();
		if (!id) return;
		const { left, bottom, top, width, height } = item.getBoundingClientRect();
		if (item.matches(".react-flow__node")) {
			const node = nodes.find((candidate) => candidate.id === id);
			if (!node || !hasMenu(node)) return;
			setContextMenu({ x: left, y: bottom, nodeId: id, trigger: item });
		} else if (edges.some((edge) => edge.id === id)) {
			setContextMenu({ x: left + width / 2, y: top + height / 2, edgeId: id, trigger: item });
		}
	};

	const contextMenuItems = useMemo(() => {
		if (!contextMenu) return [];
		if (contextMenu.nodeId) {
			const { nodeId } = contextMenu;
			const { nodes } = useCanvasStore.getState();
			const node = nodes.find((n) => n.id === nodeId);
			if (contextMenu.connecting) {
				const targets = nodes.filter(
					(target) => hasMenu(target) && target.type !== "textAnnotation",
				);
				// Enter picks the first one, so the component itself goes last.
				targets.sort((a, b) => Number(a.id === nodeId) - Number(b.id === nodeId));
				const uses = new Map<string, number>();
				for (const { data } of targets) uses.set(data.label, (uses.get(data.label) ?? 0) + 1);
				return targets.map((target) => ({
					id: target.id,
					label: target.data.label,
					showId: uses.get(target.data.label) !== 1,
					onClick: () => {
						// Shortcuts still work while the menu is open, so either may have changed.
						const { nodes } = useCanvasStore.getState();
						const endsExist = [nodeId, target.id].every((id) => nodes.some((n) => n.id === id));
						if (endsExist && !useUiStore.getState().canvasLocked) addDataFlow(nodeId, target.id);
					},
				}));
			}
			return buildNodeMenuItems({
				onConnect: canvasLocked
					? undefined
					: () => setContextMenu({ ...contextMenu, connecting: true }),
				onEditProperties: () => {
					useCanvasStore.getState().selectOnly({ nodeId });
					showInspector("properties");
				},
				onDelete: () => {
					if (contextMenu.nodeId) void requestGraphDeletion({ nodeId: contextMenu.nodeId });
				},
				onDuplicate: () => {
					if (contextMenu.nodeId) duplicateElement(contextMenu.nodeId);
				},
				onViewThreats: () => {
					useCanvasStore.getState().selectOnly({ nodeId });
					showInspector("threats");
				},
				isTextAnnotation: node?.type === "textAnnotation",
			});
		}
		if (contextMenu.edgeId) {
			const { edgeId } = contextMenu;
			return buildEdgeMenuItems({
				onEditProperties: () => {
					useCanvasStore.getState().selectOnly({ edgeId });
					showInspector("properties");
				},
				onDelete: () => {
					if (contextMenu.edgeId) void requestGraphDeletion({ edgeId: contextMenu.edgeId });
				},
				onReverseDirection: () => {
					if (contextMenu.edgeId) reverseEdge(contextMenu.edgeId);
				},
			});
		}
		return [];
	}, [contextMenu, canvasLocked, addDataFlow, duplicateElement, reverseEdge]);

	const minimapVisible = useSettingsStore((s) => s.settings.minimapVisible);
	const gridSnap = useSettingsStore((s) => s.settings.gridSnap);
	const gridSize = useSettingsStore((s) => s.settings.gridSize);

	return (
		<div ref={canvasRef} className="@container/diagram relative h-full w-full">
			{model && nodes.length === 0 && (
				<div className="absolute top-6 left-6 z-10 grid justify-items-start gap-2">
					<h2 className="text-editor-title3">Start the diagram</h2>
					<Button
						type="button"
						className="h-editor-primary rounded-editor-control"
						onClick={() => {
							const bounds = canvasRef.current?.getBoundingClientRect();
							if (!bounds) return;
							addElement(
								"generic",
								screenToFlowPosition({
									x: bounds.left + bounds.width / 2,
									y: bounds.top + bounds.height / 2,
								}),
							);
						}}
					>
						Add component
					</Button>
				</div>
			)}
			{(groups.length > 0 || layerCount > 0) && (
				<button
					type="button"
					className="absolute left-3 top-3 z-10 flex items-center gap-2 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-muted-foreground shadow-sm hover:text-foreground"
					onClick={() => useUiStore.getState().openRightPanel("architecture")}
				>
					<Layers3 className="size-3.5 text-primary" aria-hidden="true" />
					{layerCount} {layerCount === 1 ? "layer" : "layers"} · {groups.length}{" "}
					{groups.length === 1 ? "group" : "groups"}
				</button>
			)}
			<ReactFlow<DfdNode, DfdEdge>
				nodes={nodes}
				edges={canvasEdges}
				onNodesChange={handleNodesChange}
				onKeyDownCapture={(event) => {
					keyboardEvent.current = event;
				}}
				onKeyDown={(event) => {
					keyboardEvent.current = null;
					openMenuByKeyboard(event);
				}}
				onEdgesChange={handleEdgesChange}
				onConnect={onConnect}
				onConnectStart={onConnectStart}
				onConnectEnd={onConnectEnd}
				edgesReconnectable={!canvasLocked}
				onReconnect={onReconnect}
				onReconnectStart={onReconnectStart}
				onReconnectEnd={onReconnectEnd}
				isValidConnection={isValidConnection}
				onMoveEnd={(event, viewport) => {
					const refitted = sameViewport(refittedViewport.current, viewport);
					refittedViewport.current = null;
					setViewport(viewport, event === null && (initializingViewport.current || refitted));
				}}
				onDragOver={onDragOver}
				onDrop={onDrop}
				onPaneClick={onPaneClick}
				onNodeClick={onNodeClick}
				onEdgeClick={onEdgeClick}
				onNodeDragStart={onNodeDragStart}
				onNodeDragStop={onNodeDragStop}
				onNodeContextMenu={onNodeContextMenu}
				onEdgeContextMenu={onEdgeContextMenu}
				nodeTypes={nodeTypes}
				edgeTypes={edgeTypes}
				defaultEdgeOptions={defaultEdgeOptions}
				elevateEdgesOnSelect={false}
				minZoom={0.01}
				snapToGrid={gridSnap}
				snapGrid={[gridSize, gridSize]}
				multiSelectionKeyCode="Shift"
				selectionMode={SelectionMode.Partial}
				deleteKeyCode={null}
				nodesDraggable={!canvasLocked}
				nodesConnectable={!canvasLocked}
				className={
					isTauri() && navigator.platform.startsWith("Linux")
						? "bg-editor-canvas desktop-linux-canvas"
						: "bg-editor-canvas"
				}
				attributionPosition="bottom-right"
				ariaLabelConfig={controlLabels}
			>
				<Background
					variant={BackgroundVariant.Dots}
					gap={20}
					size={1}
					color="var(--editor-canvas-dot)"
				/>
				<Controls
					position="bottom-left"
					showInteractive={false}
					fitViewOptions={fitOptions}
					onFitView={() => void fitDiagram()}
					orientation="horizontal"
					className="m-4! overflow-hidden rounded-editor-control! border! border-editor-outline! bg-editor-surface! shadow-none! [&>button]:size-7! [&>button]:border-editor-line! [&>button]:bg-editor-surface! [&>button]:text-editor-secondary-label! [&>button:focus-visible]:-outline-offset-2! [&>button:hover]:bg-editor-hover!"
				>
					<ControlButton
						aria-label="Lock canvas"
						title={canvasLocked ? "Unlock canvas" : "Lock canvas"}
						aria-pressed={canvasLocked}
						onClick={() => useUiStore.getState().toggleCanvasLock()}
					>
						{canvasLocked ? (
							<Lock className="size-4" aria-hidden="true" />
						) : (
							<LockOpen className="size-4" aria-hidden="true" />
						)}
					</ControlButton>
					<ControlButton
						aria-label="Show minimap"
						title={minimapVisible ? "Hide minimap" : "Show minimap"}
						aria-pressed={minimapVisible}
						onClick={() =>
							useSettingsStore.getState().updateSetting("minimapVisible", !minimapVisible)
						}
					>
						<MapIcon className="size-4" aria-hidden="true" />
					</ControlButton>
				</Controls>
				{minimapVisible && (
					<MiniMap
						className="mb-14! rounded-editor-control! border! border-editor-line! bg-editor-surface! shadow-none! @min-[20rem]/diagram:mb-6!"
						nodeColor={(node) =>
							node.data.isBoundary || node.type === "architectureGroup"
								? "transparent"
								: "color-mix(in srgb, var(--editor-surface), var(--editor-label) 24%)"
						}
						nodeStrokeColor="var(--editor-outline)"
						nodeStrokeWidth={1}
						maskColor="color-mix(in srgb, var(--color-background) 24%, transparent)"
						maskStrokeColor="var(--color-muted-foreground)"
						maskStrokeWidth={1}
						style={{ width: 112, height: 80 }}
					/>
				)}
			</ReactFlow>
			{contextMenu && contextMenuItems.length > 0 && (
				<CanvasContextMenu
					key={contextMenu.connecting ? "connect" : "actions"}
					label={contextMenu.connecting ? "Connect to" : undefined}
					x={contextMenu.x}
					y={contextMenu.y}
					items={contextMenuItems}
					trigger={contextMenu.trigger}
					onClose={() => setContextMenu(null)}
				/>
			)}
		</div>
	);
}
