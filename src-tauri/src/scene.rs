use crate::models::{Position, SequenceView, Size, ThreatModel};
use base64::{engine::general_purpose::STANDARD, Engine};
use read_fonts::{collections::IntSet, FontRef, TableProvider};
use resvg::{tiny_skia, usvg};
use skera::{subset_font, Plan, SubsetFlags, DEFAULT_LAYOUT_FEATURES};
use std::collections::HashMap;
use std::fmt::Write;
use std::sync::OnceLock;

pub(crate) const ELEMENT_WIDTH: f64 = 208.0;
pub(crate) const ELEMENT_HEIGHT: f64 = 72.0;
pub(crate) const COLUMN_GAP: f64 = 136.0;
pub(crate) const ROW_GAP: f64 = 136.0;
pub(crate) const CONTAINER_INSET: f64 = 48.0;
const MAX_NODES: usize = 1_000;
const MAX_SIDE: f32 = 2_048.0;
const INTER_FAMILY: &str = "Inter";

fn inter_subset(characters: &IntSet<u32>) -> Result<Vec<u8>, &'static str> {
    const FONT_ERROR: &str = "Could not prepare the diagram font.";
    let font = FontRef::new(include_bytes!("../assets/fonts/InterVariable.ttf"))
        .map_err(|_| FONT_ERROR)?;
    let plan = Plan::new(
        &IntSet::empty(),
        characters,
        &font,
        SubsetFlags::default(),
        &IntSet::empty(),
        &IntSet::all(),
        &DEFAULT_LAYOUT_FEATURES.iter().copied().collect(),
        &IntSet::all(),
        &IntSet::all(),
    );
    subset_font(&font, &plan).map_err(|_| FONT_ERROR)
}

/// Advance width in Inter Medium, the face used for connector labels.
fn text_width(text: &str, max_chars: usize, font_size: f64) -> f64 {
    static FONT: OnceLock<Option<FontRef<'static>>> = OnceLock::new();
    let font = FONT
        .get_or_init(|| FontRef::new(include_bytes!("../assets/fonts/Inter-Medium.ttf")).ok())
        .as_ref();
    let tables = font.and_then(|font| {
        let units = f64::from(font.head().ok()?.units_per_em());
        Some((font.cmap().ok()?, font.hmtx().ok()?, units))
    });
    rendered_chars(text, max_chars)
        .map(|ch| {
            tables
                .as_ref()
                .and_then(|(cmap, hmtx, units)| {
                    let advance = hmtx.advance(cmap.map_codepoint(ch)?)?;
                    Some(f64::from(advance) / units)
                })
                // Characters outside Inter use a fallback face, and wide scripts fill the em.
                .unwrap_or(1.0)
                * font_size
        })
        .sum()
}

#[derive(Clone, Copy, Debug)]
struct Rect {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

impl Rect {
    fn new(position: Option<&Position>, size: Option<&Size>, fallback: Self) -> Self {
        Self {
            x: position.map_or(fallback.x, |p| {
                bounded(p.x, fallback.x, -100_000.0, 100_000.0)
            }),
            y: position.map_or(fallback.y, |p| {
                bounded(p.y, fallback.y, -100_000.0, 100_000.0)
            }),
            width: size.map_or(fallback.width, |s| {
                bounded(s.width, fallback.width, 16.0, 20_000.0)
            }),
            height: size.map_or(fallback.height, |s| {
                bounded(s.height, fallback.height, 16.0, 20_000.0)
            }),
        }
    }

    fn center(self) -> (f64, f64) {
        (self.x + self.width / 2.0, self.y + self.height / 2.0)
    }

    fn toward(self, target: (f64, f64)) -> (f64, f64) {
        let (x, y) = self.center();
        let (dx, dy) = (target.0 - x, target.1 - y);
        let scale = (dx.abs() / (self.width / 2.0))
            .max(dy.abs() / (self.height / 2.0))
            .max(1.0);
        (x + dx / scale, y + dy / scale)
    }
}

/// Moves a label clear of `obstacles`, matching the editor canvas: the nearest free side of what it
/// covers, then the nearest free side of the whole diagram.
fn clear_label(
    (x, y): (f64, f64),
    (width, height): (f64, f64),
    obstacles: &[Rect],
    accept: impl Fn((f64, f64)) -> bool,
) -> Option<(f64, f64)> {
    const GAP: f64 = 6.0;
    let overlaps = |(x, y): (f64, f64), rect: &Rect| {
        x + width / 2.0 + GAP > rect.x
            && x - width / 2.0 - GAP < rect.x + rect.width
            && y + height / 2.0 + GAP > rect.y
            && y - height / 2.0 - GAP < rect.y + rect.height
    };
    let blocking: Vec<_> = obstacles
        .iter()
        .filter(|rect| overlaps((x, y), rect))
        .copied()
        .collect();
    if blocking.is_empty() {
        return Some((x, y));
    }
    let outside = |rects: &[Rect]| {
        let edge = |of: fn(&Rect) -> f64, pick: fn(f64, f64) -> f64| {
            rects.iter().map(of).reduce(pick).unwrap_or_default()
        };
        let (clear_x, clear_y) = (width / 2.0 + GAP + 1.0, height / 2.0 + GAP + 1.0);
        [
            (edge(|r| r.x, f64::min) - clear_x, y),
            (edge(|r| r.x + r.width, f64::max) + clear_x, y),
            (x, edge(|r| r.y, f64::min) - clear_y),
            (x, edge(|r| r.y + r.height, f64::max) + clear_y),
        ]
    };
    let distance = |point: &(f64, f64)| (point.0 - x).hypot(point.1 - y);
    let mut candidates = [outside(&blocking), outside(obstacles)].concat();
    candidates.sort_by(|a, b| distance(a).total_cmp(&distance(b)));
    candidates
        .into_iter()
        .find(|point| accept(*point) && !obstacles.iter().any(|rect| overlaps(*point, rect)))
}

fn distance_to_segment(point: (f64, f64), from: (f64, f64), to: (f64, f64)) -> f64 {
    let (dx, dy) = (to.0 - from.0, to.1 - from.1);
    let length = dx * dx + dy * dy;
    let t = if length == 0.0 {
        0.0
    } else {
        (((point.0 - from.0) * dx + (point.1 - from.1) * dy) / length).clamp(0.0, 1.0)
    };
    (point.0 - from.0 - t * dx).hypot(point.1 - from.1 - t * dy)
}

struct Node<'a> {
    name: &'a str,
    caption: String,
    rect: Rect,
    fill: &'a str,
    stroke: &'a str,
    fill_opacity: f64,
    stroke_opacity: f64,
    kind: &'static str,
    font: (f64, u16),
}

struct Edge<'a> {
    from: Rect,
    to: Rect,
    name: &'a str,
    dashed: bool,
    loops: bool,
    lane: usize,
    offset: (f64, f64),
}

struct Geometry {
    boundaries: Vec<Rect>,
    groups: Vec<Rect>,
}

impl Geometry {
    fn new(model: &ThreatModel) -> Self {
        let boundaries = model
            .trust_boundaries
            .iter()
            .enumerate()
            .map(|(i, boundary)| {
                Rect::new(
                    boundary.position.as_ref(),
                    boundary.size.as_ref(),
                    Rect {
                        x: 0.0,
                        y: i as f64 * 360.0,
                        width: 640.0,
                        height: 300.0,
                    },
                )
            })
            .collect();
        let groups = model
            .groups
            .iter()
            .enumerate()
            .map(|(i, group)| {
                Rect::new(
                    group.position.as_ref(),
                    group.size.as_ref(),
                    Rect {
                        x: 680.0,
                        y: i as f64 * 320.0,
                        width: 420.0,
                        height: 280.0,
                    },
                )
            })
            .collect();
        Self { boundaries, groups }
    }

    fn element_rects<'a>(
        &'a self,
        model: &'a ThreatModel,
    ) -> impl Iterator<Item = (Rect, Rect)> + 'a {
        let membership: HashMap<_, _> = model
            .trust_boundaries
            .iter()
            .zip(&self.boundaries)
            .flat_map(|(boundary, rect)| {
                boundary.contains.iter().map(move |id| (id.as_str(), rect))
            })
            .collect();
        let groups: HashMap<_, _> = model
            .groups
            .iter()
            .zip(&self.groups)
            .map(|(group, rect)| (group.id.as_str(), rect))
            .collect();
        let mut group_positions = HashMap::new();
        model.elements.iter().enumerate().map(move |(i, element)| {
            let boundary = membership.get(element.id.as_str()).copied();
            let group = element
                .group
                .as_deref()
                .and_then(|id| groups.get(id))
                .copied();
            let local_index = boundary.or(group).map_or(i, |rect| {
                let counter = group_positions
                    .entry((rect.x.to_bits(), rect.y.to_bits()))
                    .or_insert(0);
                let index = *counter;
                *counter += 1;
                index
            });
            let mut local = Rect::new(
                element.position.as_ref(),
                element.size.as_ref(),
                Rect {
                    x: CONTAINER_INSET + (local_index % 4) as f64 * (ELEMENT_WIDTH + COLUMN_GAP),
                    y: CONTAINER_INSET + (local_index / 4) as f64 * (ELEMENT_HEIGHT + ROW_GAP),
                    width: ELEMENT_WIDTH,
                    height: ELEMENT_HEIGHT,
                },
            );
            // Group fallback positions are global; children of trust boundaries store local coordinates.
            if let Some(group) = group.filter(|_| boundary.is_none() && element.position.is_none())
            {
                local.x += group.x;
                local.y += group.y;
            }
            let mut canvas = local;
            if let Some(parent) = boundary {
                canvas.x += parent.x;
                canvas.y += parent.y;
            }
            (local, canvas)
        })
    }
}

#[cfg(not(target_arch = "wasm32"))]
pub(crate) fn node_position(model: &ThreatModel, id: &str) -> Result<Position, String> {
    let geometry = Geometry::new(model);
    let rect = if let Some(index) = model.elements.iter().position(|node| node.id == id) {
        geometry
            .element_rects(model)
            .nth(index)
            .map(|(local, _)| local)
    } else if let Some(index) = model.trust_boundaries.iter().position(|node| node.id == id) {
        geometry.boundaries.get(index).copied()
    } else {
        model
            .groups
            .iter()
            .position(|node| node.id == id)
            .and_then(|index| geometry.groups.get(index).copied())
    };
    rect.map(|rect| Position {
        x: rect.x,
        y: rect.y,
    })
    .ok_or_else(|| format!("Node not found: {id}"))
}

pub(crate) struct Scene<'a> {
    title: &'a str,
    containers: Vec<Node<'a>>,
    nodes: Vec<Node<'a>>,
    edges: Vec<Edge<'a>>,
    sequence: Option<(&'a SequenceView, &'a ThreatModel)>,
}

impl<'a> Scene<'a> {
    pub fn select(model: &'a ThreatModel, diagram_id: Option<&str>) -> Result<Self, &'static str> {
        if let Some(id) = diagram_id {
            let view = model
                .diagrams
                .iter()
                .find(|diagram| diagram.id == id)
                .ok_or("The requested diagram was not found.")?;
            if model.version == "1.1" && view.kind.as_deref() == Some("sequence") {
                if let Some(sequence) = &view.sequence {
                    if sequence.participants.len() + sequence.messages.len() > MAX_NODES {
                        return Err("The diagram is too large to render.");
                    }
                    return Ok(Self {
                        title: &view.name,
                        containers: Vec::new(),
                        nodes: Vec::new(),
                        edges: Vec::new(),
                        sequence: Some((sequence, model)),
                    });
                }
            }
        }
        Self::from_model(model)
    }

    pub fn from_model(model: &'a ThreatModel) -> Result<Self, &'static str> {
        if model.elements.len()
            + model.groups.len()
            + model.trust_boundaries.len()
            + model.data_flows.len()
            + model.relationships.len()
            > MAX_NODES
        {
            return Err("The diagram is too large to render.");
        }
        let mut containers = Vec::new();
        let mut nodes = Vec::new();
        let mut rects = HashMap::new();
        let geometry = Geometry::new(model);
        for (boundary, &rect) in model.trust_boundaries.iter().zip(&geometry.boundaries) {
            containers.push(Node {
                name: &boundary.name,
                caption: String::new(),
                rect,
                kind: "boundary",
                font: (13.0, 500),
                fill: color(boundary.fill_color.as_deref(), "none"),
                stroke: color(
                    boundary
                        .stroke_color
                        .as_deref()
                        .or(boundary.fill_color.as_deref()),
                    "#a3a5a3",
                ),
                fill_opacity: boundary.fill_opacity.unwrap_or(0.05).clamp(0.0, 1.0) * 0.03,
                stroke_opacity: boundary.stroke_opacity.unwrap_or(0.6).clamp(0.0, 0.6),
            });
        }
        for (group, &rect) in model.groups.iter().zip(&geometry.groups) {
            rects.insert(group.id.as_str(), rect);
            containers.push(Node {
                caption: String::new(),
                name: &group.name,
                rect,
                kind: "group",
                font: (13.0, 500),
                fill: "none",
                stroke: color(
                    group
                        .stroke_color
                        .as_deref()
                        .or(group.fill_color.as_deref()),
                    "#a3a5a3",
                ),
                fill_opacity: 0.0,
                stroke_opacity: group.stroke_opacity.unwrap_or(0.6).clamp(0.0, 0.6),
            });
        }
        for (element, (_, rect)) in model.elements.iter().zip(geometry.element_rects(model)) {
            rects.insert(element.id.as_str(), rect);
            let kind = match element.element_type.as_str() {
                "data_store" => "data-store",
                "external_entity" => "external-entity",
                "text" => "annotation",
                _ => "process",
            };
            let font = if kind == "annotation" {
                let bold = element.font_weight.as_deref() == Some("bold");
                let size = bounded(element.font_size.unwrap_or(14.0), 14.0, 4.0, 200.0);
                (size, if bold { 600 } else { 400 })
            } else {
                (14.0, 600)
            };
            let rect = if kind == "annotation" && element.size.is_none() {
                Rect {
                    width: text_width(&element.name, usize::MAX, font.0) + 16.0,
                    height: font.0 * 1.5 + 8.0,
                    ..rect
                }
            } else {
                rect
            };
            nodes.push(Node {
                font,
                name: &element.name,
                caption: if kind == "annotation" || rect.height < 44.0 {
                    String::new()
                } else {
                    let technologies = element.technologies.join(" · ");
                    [element.trust_zone.as_str(), technologies.as_str()]
                        .into_iter()
                        .filter(|part| !part.is_empty())
                        .collect::<Vec<_>>()
                        .join(" / ")
                },
                rect,
                kind,
                fill: color(
                    element.fill_color.as_deref(),
                    if kind == "annotation" {
                        "#16181c"
                    } else {
                        "#ffffff"
                    },
                ),
                stroke: color(element.stroke_color.as_deref(), "#a3a5a3"),
                // The canvas applies an annotation's opacity only to a color the user chose.
                fill_opacity: if kind == "annotation"
                    && color(element.fill_color.as_deref(), "").is_empty()
                {
                    1.0
                } else {
                    opacity(element.fill_opacity)
                },
                stroke_opacity: opacity(element.stroke_opacity),
            });
        }
        let mut lanes = HashMap::new();
        let mut edge = |from: &'a str, to: &'a str, name, dashed, offset: Option<&Position>| {
            let from_rect = *rects.get(from)?;
            let to_rect = *rects.get(to)?;
            let lane = lanes.entry((from, to)).or_insert(0);
            let index = *lane;
            *lane += 1;
            Some(Edge {
                from: from_rect,
                to: to_rect,
                name,
                dashed,
                loops: from == to,
                lane: index,
                offset: offset.map_or((0.0, 0.0), |p| {
                    (
                        bounded(p.x, 0.0, -100_000.0, 100_000.0),
                        bounded(p.y, 0.0, -100_000.0, 100_000.0),
                    )
                }),
            })
        };
        let mut edges: Vec<_> = model
            .data_flows
            .iter()
            .filter_map(|f| {
                edge(
                    &f.from,
                    &f.to,
                    if f.name.is_empty() {
                        &f.protocol
                    } else {
                        &f.name
                    },
                    false,
                    f.label_offset.as_ref(),
                )
            })
            .collect();
        edges.extend(model.relationships.iter().filter_map(|r| {
            edge(
                &r.from,
                &r.to,
                r.name.as_deref().unwrap_or(&r.relationship_type),
                true,
                r.label_offset.as_ref(),
            )
        }));
        Ok(Self {
            title: &model.metadata.title,
            containers,
            nodes,
            edges,
            sequence: None,
        })
    }

    pub fn svg(&self) -> Result<String, &'static str> {
        self.render_svg(true)
    }

    pub fn png(&self) -> Result<Vec<u8>, &'static str> {
        png(&self.render_svg(false)?)
    }

    fn render_svg(&self, embed_font: bool) -> Result<String, &'static str> {
        if let Some((sequence, model)) = self.sequence {
            let (shapes, width, height) = sequence_shapes(sequence, model)?;
            return self.render_svg_document(shapes, (0.0, 0.0, width, height), embed_font);
        }
        let (mut x, mut y, mut right, mut bottom) = (0.0_f64, 0.0_f64, 320.0_f64, 160.0_f64);
        for node in self.containers.iter().chain(&self.nodes) {
            let r = node.rect;
            x = x.min(r.x - 64.0);
            y = y.min(r.y - 80.0);
            right = right.max(r.x + r.width + 64.0);
            bottom = bottom.max(r.y + r.height + 64.0);
        }
        let mut shapes = SvgShapes::default();
        for node in &self.containers {
            node.draw(&mut shapes);
        }
        // Labels the user placed hold their position, so automatic labels work around them.
        let components: Vec<_> = self.nodes.iter().map(|node| node.rect).collect();
        let (placed, automatic): (Vec<_>, Vec<_>) = self
            .edges
            .iter()
            .partition(|edge| edge.offset != (0.0, 0.0));
        let mut labels = Vec::new();
        for edge in placed.into_iter().chain(automatic) {
            labels.extend(edge.draw(&mut shapes, &components, &labels));
        }
        for node in &self.nodes {
            node.draw(&mut shapes);
        }
        shapes.markup.push_str(&shapes.edge_labels);
        if !shapes.markup.is_empty() {
            let labels = parse_svg(&format!(
                r#"<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><g font-family="{INTER_FAMILY}, sans-serif">{}</g></svg>"#,
                shapes.markup
            ))?;
            if let Some(bounds) = labels.root().abs_bounding_box() {
                x = x.min(f64::from(bounds.left()) - 8.0);
                y = y.min(f64::from(bounds.top()) - 8.0);
                right = right.max(f64::from(bounds.right()) + 8.0);
                bottom = bottom.max(f64::from(bounds.bottom()) + 8.0);
            }
        }
        self.render_svg_document(shapes, (x, y, right - x, bottom - y), embed_font)
    }

    fn render_svg_document(
        &self,
        shapes: SvgShapes,
        (x, y, width, height): (f64, f64, f64, f64),
        embed_font: bool,
    ) -> Result<String, &'static str> {
        let title = xml_text(rendered_chars(self.title, 240));
        let scale = (f64::from(MAX_SIDE) / width.max(height)).min(1.0);
        let mut styles = String::new();
        let font = if embed_font && !shapes.characters.is_empty() {
            Some(inter_subset(&shapes.characters)?)
        } else {
            None
        };
        if let Some(font) = font {
            let font = STANDARD.encode(font);
            let license = xml_text(include_str!("../../public/fonts/Inter-OFL.txt").chars());
            let _ = write!(
                styles,
                "<metadata>{license}</metadata><style>@font-face{{font-family:{INTER_FAMILY};src:url(data:font/ttf;base64,{font}) format('truetype');font-weight:100 900;}}</style>",
            );
        }
        let mut svg = format!(
            r##"<svg xmlns="http://www.w3.org/2000/svg" width="{:.0}" height="{:.0}" viewBox="{x:.2} {y:.2} {width:.2} {height:.2}">
<title>{title}</title><defs>{styles}<marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path fill="#606973" d="M0 0L10 5L0 10z"/></marker></defs>
<rect x="{x:.2}" y="{y:.2}" width="{width:.2}" height="{height:.2}" fill="#f7f8fa"/>
<g font-family="{INTER_FAMILY}, sans-serif" fill="#16181c">"##,
            (width * scale).ceil(),
            (height * scale).ceil(),
        );
        svg.push_str(&shapes.markup);
        svg.push_str("</g></svg>\n");
        Ok(svg)
    }
}

fn sequence_shapes(
    sequence: &SequenceView,
    model: &ThreatModel,
) -> Result<(SvgShapes, f64, f64), &'static str> {
    let names: HashMap<_, _> = model
        .elements
        .iter()
        .map(|el| (el.id.as_str(), el.name.as_str()))
        .collect();
    let mut shapes = SvgShapes::default();
    let width = (240.0 * sequence.participants.len() as f64 + 320.0).max(620.0);
    let height = 160.0 + 56.0 * sequence.messages.len() as f64;
    let mut lifelines = HashMap::new();
    for (index, participant) in sequence.participants.iter().enumerate() {
        let x = 280.0 + index as f64 * 240.0;
        let caption = shapes.text(
            names
                .get(participant.element_id.as_str())
                .ok_or("Invalid sequence participant.")?,
            24,
        );
        lifelines.insert(participant.id.as_str(), x);
        let _ = write!(
            shapes.markup,
            r##"<path d="M{x} 56V{}" fill="none" stroke="#a2aaa7" stroke-dasharray="5 5"/><rect x="{}" y="22" width="208" height="34" rx="4" fill="#fff" stroke="#a2aaa7"/><text x="{x}" y="44" text-anchor="middle" font-size="14">{caption}</text>"##,
            height - 24.0,
            x - 104.0,
        );
    }
    for (index, message) in sequence.messages.iter().enumerate() {
        let from = *lifelines
            .get(message.from.as_str())
            .ok_or("Invalid sequence endpoint.")?;
        let to = *lifelines
            .get(message.to.as_str())
            .ok_or("Invalid sequence endpoint.")?;
        let y = 108.0 + index as f64 * 56.0;
        let label = shapes.text(&message.label, 38);
        let label_x = (from + to) / 2.0;
        let stroke = if message.flow_id.is_some() {
            "#197450"
        } else {
            "#606973"
        };
        let path = if from == to {
            format!("M{from} {y}h34v18H{from}")
        } else {
            format!("M{from} {y}H{to}")
        };
        let _ = write!(
            shapes.markup,
            r##"<text x="{label_x}" y="{}" text-anchor="middle" font-size="13">{label}</text><path d="{path}" fill="none" stroke="{stroke}" stroke-width="2" marker-end="url(#arrow)"/>"##,
            y - 8.0,
        );
    }
    Ok((shapes, width, height))
}

#[derive(Default)]
struct SvgShapes {
    markup: String,
    edge_labels: String,
    characters: IntSet<u32>,
}

impl SvgShapes {
    fn text(&mut self, text: &str, max_chars: usize) -> String {
        xml_text(rendered_chars(text, max_chars).inspect(|ch| {
            self.characters.insert(u32::from(*ch));
        }))
    }
}

impl Node<'_> {
    fn draw(&self, shapes: &mut SvgShapes) {
        let Rect {
            x,
            y,
            width,
            height,
        } = self.rect;
        let dash = if self.kind == "boundary" {
            r#" stroke-dasharray="5 5""#
        } else {
            ""
        };
        let is_container = matches!(self.kind, "boundary" | "group");
        let rx = if is_container || self.kind == "process" {
            10
        } else {
            6
        };
        if self.kind == "annotation" {
            let label = shapes.text(self.name, usize::MAX);
            let (size, weight) = self.font;
            let _ = writeln!(
                shapes.markup,
                r#"<g class="annotation"><text x="{:.2}" y="{:.2}" font-size="{size}" font-weight="{weight}" fill="{}" fill-opacity="{:.3}">{label}</text></g>"#,
                x + 8.0,
                y + 4.0 + size * 1.1,
                self.fill,
                self.fill_opacity,
            );
            return;
        }
        let label = shapes.text(self.name, (width / 8.0).floor().max(1.0) as usize);
        let (font_size, weight) = self.font;
        let (label_x, label_y, anchor, ink) = if is_container {
            (x + 30.0, y + 25.0, "start", "#505863")
        } else {
            (
                x + width / 2.0,
                y + height / 2.0 + if self.caption.is_empty() { 5.0 } else { -4.0 },
                "middle",
                "#16181c",
            )
        };
        let svg = &mut shapes.markup;
        let _ = writeln!(
            svg,
            r#"<g class="{}"><rect x="{x:.2}" y="{y:.2}" width="{width:.2}" height="{height:.2}" rx="{rx}" fill="{}" fill-opacity="{:.3}" stroke="{}" stroke-opacity="{:.2}"{dash}/>"#,
            self.kind, self.fill, self.fill_opacity, self.stroke, self.stroke_opacity,
        );
        if is_container {
            let _ = writeln!(
                svg,
                r#"<circle cx="{:.2}" cy="{:.2}" r="3" fill="{}"/>"#,
                x + 19.0,
                y + 21.0,
                self.stroke,
            );
        }
        let _ = writeln!(
            svg,
            r#"<text x="{label_x:.2}" y="{label_y:.2}" font-size="{font_size}" font-weight="{weight}" text-anchor="{anchor}" fill="{ink}">{label}</text>"#,
        );
        if !self.caption.is_empty() {
            let caption = shapes.text(&self.caption, (width / 7.0).floor().max(1.0) as usize);
            let caption_y = label_y + 17.0;
            let _ = writeln!(
                shapes.markup,
                r##"<text x="{label_x:.2}" y="{caption_y:.2}" font-size="12" font-weight="400" text-rendering="geometricPrecision" style="font-kerning:normal" text-anchor="middle" fill="#505863">{caption}</text>"##,
            );
        }
        shapes.markup.push_str("</g>\n");
    }
}

impl Edge<'_> {
    /// Draws the connector and its label, and returns the label's bounds if it has one.
    ///
    /// A label always clears `components`. An automatic label also moves off earlier `labels`, but
    /// only while it stays beside its own line: overlapping a label reads better than sitting by
    /// the wrong one.
    fn draw(&self, shapes: &mut SvgShapes, components: &[Rect], labels: &[Rect]) -> Option<Rect> {
        const NEAR_LINE: f64 = 48.0;
        const FONT_SIZE: f64 = 13.0;
        const MAX_CHARS: usize = 80;
        let offset = self.lane as f64 * 36.0;
        let (cx, _) = self.from.center();
        let top = self.from.y;
        let ((x, y), (to_x, to_y)) = if self.loops {
            ((cx - 16.0, top), (cx + 16.0, top))
        } else {
            (
                self.from.toward(self.to.center()),
                self.to.toward(self.from.center()),
            )
        };
        let (mid_x, mid_y) = ((x + to_x) / 2.0, (y + to_y) / 2.0);
        let (mut path, default_label) = if self.loops {
            let peak = top - 54.0 - offset;
            (
                format!(
                    "M{x:.2} {top:.2} C{:.2} {peak:.2} {:.2} {peak:.2} {to_x:.2} {top:.2}",
                    cx - 36.0,
                    cx + 36.0,
                ),
                (cx, top - 40.5 - offset * 0.75),
            )
        } else {
            let (bend_x, bend_y) = if (to_y - y).abs() > (to_x - x).abs() {
                (offset, 0.0)
            } else {
                (0.0, offset)
            };
            (
                format!(
                    "M{x:.2} {y:.2} Q{:.2} {:.2} {to_x:.2} {to_y:.2}",
                    mid_x + bend_x,
                    mid_y + bend_y,
                ),
                (mid_x + bend_x / 2.0, mid_y + bend_y / 2.0),
            )
        };
        let size = (
            text_width(self.name, MAX_CHARS, FONT_SIZE) + 16.0,
            FONT_SIZE + 9.0,
        );
        let wanted = (
            default_label.0 + self.offset.0,
            default_label.1 + self.offset.1,
        );
        let clear = clear_label(wanted, size, components, |_| true).unwrap_or(wanted);
        let (label_x, label_y) = if self.offset != (0.0, 0.0) || labels.is_empty() {
            clear
        } else {
            let obstacles = [components, labels].concat();
            // A loop's label sits above the curve, so it is measured from its usual spot instead.
            let line = if self.loops {
                (default_label, default_label)
            } else {
                ((x, y), (to_x, to_y))
            };
            let off_line = |point| distance_to_segment(point, line.0, line.1);
            let limit = off_line(clear).max(NEAR_LINE);
            clear_label(wanted, size, &obstacles, |point| off_line(point) <= limit).unwrap_or(clear)
        };
        if self.offset != (0.0, 0.0) {
            let control_x = 2.0 * label_x - mid_x;
            let control_y = 2.0 * label_y - mid_y;
            path = format!("M{x:.2} {y:.2} Q{control_x:.2} {control_y:.2} {to_x:.2} {to_y:.2}");
        }
        let dash = if self.dashed {
            r#" stroke-dasharray="6 4""#
        } else {
            ""
        };
        let _ = write!(
            shapes.markup,
            r##"<path d="{path}" fill="none" stroke="#606973" stroke-width="1.25" marker-end="url(#arrow)"{dash}/>"##
        );
        let label = shapes.text(self.name, MAX_CHARS);
        if label.is_empty() {
            return None;
        }
        let bounds = Rect {
            x: label_x - size.0 / 2.0,
            y: label_y - size.1 / 2.0,
            width: size.0,
            height: size.1,
        };
        let _ = writeln!(
            shapes.edge_labels,
            r##"<rect x="{:.2}" y="{:.2}" width="{:.2}" height="{:.2}" rx="4" fill="#ffffff" stroke="#dcdfe3"/><text x="{label_x:.2}" y="{:.2}" text-anchor="middle" font-size="{FONT_SIZE}" font-weight="500" fill="#505863">{label}</text>"##,
            bounds.x,
            bounds.y,
            bounds.width,
            bounds.height,
            label_y + FONT_SIZE * 0.35,
        );
        Some(bounds)
    }
}

fn opacity(value: Option<f64>) -> f64 {
    bounded(value.unwrap_or(1.0), 1.0, 0.0, 1.0)
}

fn bounded(value: f64, fallback: f64, min: f64, max: f64) -> f64 {
    if value.is_finite() {
        value.clamp(min, max)
    } else {
        fallback
    }
}

fn color<'a>(value: Option<&'a str>, fallback: &'a str) -> &'a str {
    value
        .filter(|value| {
            matches!(value.len(), 4 | 7)
                && value.starts_with('#')
                && value.as_bytes()[1..].iter().all(u8::is_ascii_hexdigit)
        })
        .unwrap_or(fallback)
}

fn rendered_chars(text: &str, max_chars: usize) -> impl Iterator<Item = char> + '_ {
    text.chars()
        .filter(|ch| !ch.is_control() && *ch != '\u{fffe}' && *ch != '\u{ffff}')
        .take(max_chars)
}

fn xml_text(text: impl Iterator<Item = char>) -> String {
    let mut output = String::new();
    for ch in text {
        match ch {
            '&' => output.push_str("&amp;"),
            '<' => output.push_str("&lt;"),
            '>' => output.push_str("&gt;"),
            _ => output.push(ch),
        }
    }
    output
}

fn parse_svg(svg: &str) -> Result<usvg::Tree, &'static str> {
    static FONTS: OnceLock<std::sync::Arc<usvg::fontdb::Database>> = OnceLock::new();
    let fontdb = FONTS.get_or_init(|| {
        let mut db = usvg::fontdb::Database::new();
        for face in [
            include_bytes!("../assets/fonts/Inter-Regular.ttf").as_slice(),
            include_bytes!("../assets/fonts/Inter-Medium.ttf").as_slice(),
            include_bytes!("../assets/fonts/Inter-SemiBold.ttf").as_slice(),
        ] {
            db.load_font_data(face.to_vec());
        }
        db.load_font_data(include_bytes!("../assets/fonts/DejaVuSans.ttf").to_vec());
        db.set_sans_serif_family(INTER_FAMILY);
        std::sync::Arc::new(db)
    });
    let options = usvg::Options {
        font_family: "sans-serif".into(),
        fontdb: fontdb.clone(),
        ..Default::default()
    };
    usvg::Tree::from_str(svg, &options).map_err(|_| "Could not render the diagram.")
}

fn png(svg: &str) -> Result<Vec<u8>, &'static str> {
    let tree = parse_svg(svg)?;
    let size = tree.size().to_int_size();
    if size.width() > MAX_SIDE as u32 || size.height() > MAX_SIDE as u32 {
        return Err("The diagram is too large to render.");
    }
    let mut pixmap = tiny_skia::Pixmap::new(size.width(), size.height())
        .ok_or("Could not allocate the diagram image.")?;
    resvg::render(
        &tree,
        tiny_skia::Transform::identity(),
        &mut pixmap.as_mut(),
    );
    pixmap
        .encode_png()
        .map_err(|_| "Could not encode the diagram as PNG.")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cloud_service_paints_full_annotation_and_flow_labels_after_node_fills() {
        let model = serde_yaml::from_str(include_str!(
            "../../src/lib/architecture-starters/cloud-service.thf"
        ))
        .unwrap();
        let scene = Scene::select(&model, None).unwrap();
        let svg = scene.render_svg(false).unwrap();
        assert!(svg.contains("TLS on both application hops"));
        assert!(
            svg.find("Read and write orders").unwrap()
                > svg.rfind("<g class=\"annotation\">").unwrap()
        );
        assert!(!scene.png().unwrap().is_empty());
    }

    /// Regenerate with `UPDATE_LANDING_PREVIEW=1 cargo test landing_preview`.
    #[test]
    fn landing_preview_matches_the_renderer() {
        let path = concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../public/cloud-service-preview.svg"
        );
        let model = serde_yaml::from_str(include_str!(
            "../../src/lib/architecture-starters/cloud-service.thf"
        ))
        .unwrap();
        let svg = Scene::from_model(&model).unwrap().svg().unwrap();
        if std::env::var_os("UPDATE_LANDING_PREVIEW").is_some() {
            std::fs::write(path, &svg).unwrap();
        }
        let committed = std::fs::read_to_string(path).unwrap();
        assert!(
            committed.replace("\r\n", "\n") == svg,
            "The landing preview is out of date."
        );
    }

    #[test]
    fn rendered_labels_clear_components_and_each_other() {
        for source in [
            include_str!("../../src/lib/architecture-starters/ai-application.thf"),
            include_str!("../../src/lib/architecture-starters/cloud-service.thf"),
            include_str!("../../src/lib/architecture-starters/data-platform.thf"),
            include_str!("../../src/lib/architecture-starters/desktop-app.thf"),
            include_str!("../../src/lib/architecture-starters/event-pipeline.thf"),
            include_str!("../../tests/fixtures/thf/architecture-canonical-full.thf"),
        ] {
            let model: ThreatModel = serde_yaml::from_str(source).unwrap();
            let scene = Scene::from_model(&model).unwrap();
            let svg = scene.render_svg(false).unwrap();
            let mut occupied: Vec<_> = scene.nodes.iter().map(|node| node.rect).collect();
            let labels = label_rects(&svg);
            for label_rect in labels.iter().copied() {
                assert!(
                    occupied
                        .iter()
                        .all(|rect| label_rect.x >= rect.x + rect.width
                            || label_rect.x + label_rect.width <= rect.x
                            || label_rect.y >= rect.y + rect.height
                            || label_rect.y + label_rect.height <= rect.y),
                    "{} covers something: {label_rect:?}",
                    model.metadata.title
                );
                occupied.push(label_rect);
            }
            assert_eq!(labels.len(), scene.edges.len());
        }
    }

    fn label_rects(svg: &str) -> Vec<Rect> {
        svg.split("<rect ")
            .filter(|rect| rect.contains(r##"rx="4" fill="#ffffff" stroke="#dcdfe3""##))
            .map(|label| {
                let value = |name: &str| -> f64 {
                    let rest = label.split(&format!("{name}=\"")).nth(1).unwrap();
                    rest.split('"').next().unwrap().parse().unwrap()
                };
                Rect {
                    x: value("x"),
                    y: value("y"),
                    width: value("width"),
                    height: value("height"),
                }
            })
            .collect()
    }

    #[test]
    fn moved_labels_hold_their_place_and_clear_only_components() {
        let mut model: ThreatModel = serde_yaml::from_str(include_str!(
            "../../src/lib/architecture-starters/cloud-service.thf"
        ))
        .unwrap();
        let automatic = label_rects(
            &Scene::from_model(&model)
                .unwrap()
                .render_svg(false)
                .unwrap(),
        );
        // Move "Load storefront" onto where "Read and write orders" sits by default.
        let target = automatic[1].center();
        let start = automatic[0].center();
        model.data_flows[0].label_offset = Some(Position {
            x: target.0 - start.0,
            y: target.1 - start.1,
        });
        let labels = label_rects(
            &Scene::from_model(&model)
                .unwrap()
                .render_svg(false)
                .unwrap(),
        );
        assert_eq!(
            labels[0].center(),
            target,
            "the moved label keeps its place"
        );
        assert_ne!(labels[1].center(), target, "the automatic label moves");

        // A label moved onto a component still clears it.
        let api = Scene::from_model(&model).unwrap().nodes[1].rect;
        model.data_flows[0].label_offset = Some(Position {
            x: api.center().0 - start.0,
            y: api.center().1 - start.1,
        });
        let label = label_rects(
            &Scene::from_model(&model)
                .unwrap()
                .render_svg(false)
                .unwrap(),
        )[0];
        assert!(
            label.y + label.height <= api.y || label.y >= api.y + api.height,
            "{label:?} covers {api:?}"
        );
    }

    #[test]
    fn moved_labels_may_overlap_each_other() {
        let from = Rect {
            x: 0.0,
            y: 0.0,
            width: 20.0,
            height: 20.0,
        };
        let edge = |to: Rect, offset| Edge {
            from,
            to,
            name: "Moved",
            dashed: false,
            loops: false,
            lane: 0,
            offset,
        };
        let scene = Scene {
            title: "Moved labels",
            containers: vec![],
            nodes: vec![],
            sequence: None,
            edges: vec![
                edge(Rect { x: 200.0, ..from }, (0.0, 100.0)),
                edge(Rect { y: 200.0, ..from }, (100.0, 0.0)),
            ],
        };
        let labels = label_rects(&scene.render_svg(false).unwrap());
        assert_eq!(labels[0].center(), labels[1].center());
    }

    #[test]
    fn a_crowded_label_takes_a_farther_spot_on_its_line() {
        let from = Rect {
            x: 0.0,
            y: 0.0,
            width: 20.0,
            height: 20.0,
        };
        let edge = Edge {
            from,
            to: Rect { x: 300.0, ..from },
            name: "Moved",
            dashed: false,
            loops: false,
            lane: 0,
            offset: (0.0, 0.0),
        };
        let alone = edge.draw(&mut SvgShapes::default(), &[], &[]).unwrap();
        let (x, y) = alone.center();
        let label = |cx: f64, cy: f64, width: f64| Rect {
            x: cx - width / 2.0,
            y: cy - 11.0,
            width,
            height: 22.0,
        };
        // Taken: the usual spot, the spots above and below it, and the spot to its left.
        let labels = [
            label(x, y, 100.0),
            label(x, y - 30.0, 100.0),
            label(x, y + 30.0, 100.0),
            label(x - 100.0, y, 100.0),
        ];
        let placed = edge
            .draw(&mut SvgShapes::default(), &[from, edge.to], &labels)
            .unwrap();
        assert_eq!(placed.center().1, y, "stays on the line");
        assert!(
            placed.center().0 > x + 50.0,
            "moves past the label to its right"
        );
    }

    #[test]
    fn loop_labels_stay_above_their_component() {
        let component = Rect {
            x: 0.0,
            y: 0.0,
            width: 208.0,
            height: 72.0,
        };
        let mut labels = Vec::new();
        for lane in 0..3 {
            let edge = Edge {
                from: component,
                to: component,
                name: "Retry",
                dashed: false,
                loops: true,
                lane,
                offset: (0.0, 0.0),
            };
            let label = edge
                .draw(&mut SvgShapes::default(), &[component], &labels)
                .unwrap();
            assert!(
                label.y + label.height <= component.y,
                "loop {lane}: {label:?}"
            );
            labels.push(label);
        }
    }

    #[test]
    fn characters_outside_inter_reserve_a_full_em() {
        assert_eq!(text_width("注文", 80, 13.0), 26.0);
    }

    #[test]
    fn crowded_labels_stay_near_their_connectors() {
        let mut model: ThreatModel = serde_yaml::from_str(include_str!(
            "../../src/lib/architecture-starters/cloud-service.thf"
        ))
        .unwrap();
        let template = model.elements[0].clone();
        let flow = model.data_flows[0].clone();
        model.elements = (0..20)
            .map(|i| {
                let mut element = template.clone();
                element.id = format!("s{i}");
                element.name = format!("Service {i}");
                element.position = Some(Position {
                    x: f64::from(i % 5) * 300.0,
                    y: f64::from(i / 5) * 200.0,
                });
                element
            })
            .collect();
        model.groups.clear();
        model.relationships.clear();
        model.data_flows = (0..40)
            .map(|i| {
                let mut f = flow.clone();
                f.id = format!("f{i}");
                f.name = format!("Connector label {i}");
                f.from = format!("s{}", i % 20);
                f.to = format!("s{}", (i * 7 + 1) % 20);
                f
            })
            .collect();
        let scene = Scene::from_model(&model).unwrap();
        let components: Vec<_> = scene.nodes.iter().map(|node| node.rect).collect();
        let mut labels = Vec::new();
        for edge in &scene.edges {
            let line = (
                edge.from.toward(edge.to.center()),
                edge.to.toward(edge.from.center()),
            );
            let off_line = |label: Rect| distance_to_segment(label.center(), line.0, line.1);
            let alone = edge
                .draw(&mut SvgShapes::default(), &components, &[])
                .unwrap();
            let placed = edge
                .draw(&mut SvgShapes::default(), &components, &labels)
                .unwrap();
            assert!(
                off_line(placed) <= off_line(alone).max(48.0),
                "{} drifted",
                edge.name
            );
            labels.push(placed);
        }
    }

    #[test]
    fn annotations_render_as_plain_styled_text() {
        let mut model: ThreatModel = serde_yaml::from_str(include_str!(
            "../../src/lib/architecture-starters/cloud-service.thf"
        ))
        .unwrap();
        let note = &mut model.elements[3];
        note.font_size = Some(20.0);
        note.font_weight = Some("bold".into());
        note.fill_color = Some("#aa2200".into());
        let svg = Scene::from_model(&model)
            .unwrap()
            .render_svg(false)
            .unwrap();
        let annotation = svg.split("<g class=\"annotation\">").nth(1).unwrap();
        let annotation = annotation.split("</g>").next().unwrap();
        assert!(annotation.contains(r##"font-size="20" font-weight="600" fill="#aa2200""##));
        assert!(!annotation.contains("<rect"));
    }

    #[test]
    fn annotation_opacity_applies_only_to_a_chosen_color() {
        let mut model: ThreatModel = serde_yaml::from_str(include_str!(
            "../../src/lib/architecture-starters/cloud-service.thf"
        ))
        .unwrap();
        model.elements[3].fill_opacity = Some(0.0);
        let svg = Scene::from_model(&model)
            .unwrap()
            .render_svg(false)
            .unwrap();
        assert!(svg.contains(r##"fill="#16181c" fill-opacity="1.000">TLS"##));
        model.elements[3].fill_color = Some("#aa2200".into());
        let svg = Scene::from_model(&model)
            .unwrap()
            .render_svg(false)
            .unwrap();
        assert!(svg.contains(r##"fill="#aa2200" fill-opacity="0.000">TLS"##));
    }

    #[test]
    fn flow_label_offset_moves_the_text_and_routes_through_its_position() {
        let mut edge = Edge {
            from: Rect {
                x: 0.0,
                y: 0.0,
                width: 20.0,
                height: 20.0,
            },
            to: Rect {
                x: 100.0,
                y: 0.0,
                width: 20.0,
                height: 20.0,
            },
            name: "Order",
            dashed: false,
            loops: false,
            lane: 0,
            offset: (0.0, 0.0),
        };
        let label = edge.draw(&mut SvgShapes::default(), &[], &[]).unwrap();
        assert_eq!(label.center(), (60.0, 10.0));
        edge.offset = (12.0, 20.0);
        let mut shapes = SvgShapes::default();
        let label = edge.draw(&mut shapes, &[], &[]).unwrap();
        assert_eq!(label.center(), (72.0, 30.0));
        assert!(shapes
            .markup
            .contains("M20.00 10.00 Q84.00 50.00 100.00 10.00"));
    }

    #[test]
    fn export_bounds_fit_a_wide_offset_label() {
        let from = Rect {
            x: 0.0,
            y: 0.0,
            width: 20.0,
            height: 20.0,
        };
        let to = Rect { x: 100.0, ..from };
        let scene = Scene {
            title: "Wide flow label",
            containers: vec![],
            nodes: vec![],
            sequence: None,
            edges: vec![Edge {
                from,
                to,
                name: "WWWWWWWWWWWWWWWWWWWWWWWWWWWW",
                dashed: false,
                loops: false,
                lane: 0,
                offset: (1000.0, 0.0),
            }],
        };
        let svg = scene.svg().unwrap();
        let width = |svg: &str| {
            svg.split("viewBox=\"")
                .nth(1)
                .unwrap()
                .split_whitespace()
                .nth(2)
                .unwrap()
                .parse::<f64>()
                .unwrap()
        };
        let mut shapes = SvgShapes::default();
        scene.edges[0].draw(&mut shapes, &[], &[]);
        let measured = parse_svg(&format!(
            r#"<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><g font-family="{INTER_FAMILY}, sans-serif">{}</g></svg>"#,
            shapes.edge_labels
        )).unwrap();
        let right = f64::from(
            measured
                .root()
                .abs_bounding_box()
                .expect("label bounds")
                .right(),
        );
        assert!(right > 1060.0 + 64.0);
        assert!(width(&svg) >= right + 7.99);
        let png = tiny_skia::Pixmap::decode_png(&scene.png().unwrap()).unwrap();
        assert_eq!(f64::from(png.width()), width(&svg).ceil());
    }

    #[test]
    fn subset_keeps_rendered_characters_and_layout() {
        let mut shapes = SvgShapes::default();
        assert_eq!(shapes.text("A&VàZ", 4), "A&amp;Và");
        let bytes = inter_subset(&shapes.characters).unwrap();
        let face = FontRef::new(&bytes).unwrap();
        let cmap = face.cmap().unwrap();
        for ch in ['A', '&', 'V', 'à'] {
            assert!(cmap.map_codepoint(ch).is_some(), "missing {ch}");
        }
        for ch in ['Z', 'm', 'p', ';'] {
            assert!(cmap.map_codepoint(ch).is_none(), "unexpected {ch}");
        }
        assert!(face.gpos().is_ok());
        assert!(face.fvar().is_ok());
    }
}
