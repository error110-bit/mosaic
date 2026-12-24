#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import ts from "typescript";

/**
 * Mosaic Lesson Static Evaluator
 *
 * Performs objective architectural, toolkit, and compliance checks on AI-generated lessons.
 * Does not attempt to score subjective educational or visual quality.
 */

/**
 * Collects what a lesson actually uses from its syntax tree, so names that only
 * appear in text, comments, or unused imports are never counted.
 */
function collectUsage(sourceCode, fileName) {
  const sourceFile = ts.createSourceFile(fileName, sourceCode, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const usage = {
    modules: new Set(),
    constructed: new Set(),
    called: new Set(),
    properties: new Set(),
    components: new Map(), // Mosaic component name -> number of JSX uses
    elements: new Set(),
    attributes: new Set(),
  };
  const mosaicImports = new Map(); // local name -> exported name
  const mosaicNamespaces = new Set();

  for (const statement of sourceFile.statements) {
    if (!ts.isImportDeclaration(statement)) continue;
    const moduleName = statement.moduleSpecifier.text;
    usage.modules.add(moduleName);
    const bindings = statement.importClause?.namedBindings;
    if (!bindings || !["@mosaic/ui", "@mosaic/simulation"].includes(moduleName)) continue;
    if (ts.isNamespaceImport(bindings)) mosaicNamespaces.add(bindings.name.text);
    else for (const item of bindings.elements) mosaicImports.set(item.name.text, (item.propertyName ?? item.name).text);
  }

  const mosaicName = (expression) => {
    if (ts.isIdentifier(expression)) return mosaicImports.get(expression.text);
    if (ts.isPropertyAccessExpression(expression) && ts.isIdentifier(expression.expression) && mosaicNamespaces.has(expression.expression.text)) return expression.name.text;
    return undefined;
  };

  const visit = (node) => {
    if (ts.isNewExpression(node)) {
      const name = mosaicName(node.expression);
      if (name) usage.constructed.add(name);
    } else if (ts.isCallExpression(node)) {
      const name = mosaicName(node.expression);
      if (name) usage.called.add(name);
    } else if (ts.isPropertyAssignment(node) || ts.isShorthandPropertyAssignment(node) || (ts.isMethodDeclaration(node) && ts.isObjectLiteralExpression(node.parent))) {
      if (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name)) usage.properties.add(node.name.text);
    } else if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const name = mosaicName(node.tagName);
      if (name) usage.components.set(name, (usage.components.get(name) ?? 0) + 1);
      else usage.elements.add(node.tagName.getText(sourceFile));
    } else if (ts.isJsxAttribute(node)) {
      usage.attributes.add(node.name.getText(sourceFile));
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return usage;
}

/** Runs every static check and returns the messages grouped by report section. */
export function evaluateLesson(sourceCode, fileName = "lesson.tsx") {
  const usage = collectUsage(sourceCode, fileName);
  const count = (name) => usage.components.get(name) ?? 0;

  const results = {
    architecture: [],
    toolkit: [],
    education: [],
    learnerExperience: [],
    warnings: [],
    criticalErrors: [],
  };

  // 1. Architecture Checks
  const importsSimulation = usage.modules.has("@mosaic/simulation");
  const importsUI = usage.modules.has("@mosaic/ui");
  const usesSimulationEngine = usage.constructed.has("SimulationEngine");
  const usesController = usage.called.has("useSimulationController");
  const usesOnStep = usage.properties.has("onStep");
  const usesDeclarativeTransitions = usage.properties.has("transitions");
  const usesEventRules = usage.properties.has("eventRules");

  if (importsSimulation) {
    results.architecture.push("✓ @mosaic/simulation imported");
  } else {
    results.criticalErrors.push("✗ @mosaic/simulation is not imported");
  }

  if (importsUI) {
    results.architecture.push("✓ @mosaic/ui imported");
  } else {
    results.criticalErrors.push("✗ @mosaic/ui is not imported");
  }

  if (usesSimulationEngine) {
    results.architecture.push("✓ SimulationEngine instantiated");
  } else {
    results.criticalErrors.push("✗ SimulationEngine not detected");
  }

  if (usesController) {
    results.architecture.push("✓ useSimulationController hook detected");
  } else {
    results.warnings.push("⚠ useSimulationController not detected; ensure React is wired to engine");
  }

  if (usesDeclarativeTransitions) {
    results.architecture.push("✓ Declarative transitions detected in spec");
  }

  if (usesEventRules) {
    results.architecture.push("✓ Declarative eventRules detected in spec");
  }

  if (usesOnStep) {
    results.warnings.push("⚠ onStep callback detected: review that it remains a suitable escape hatch for this simulation logic");
  }

  // 2. Third-Party Raw Leakage Checks (Default vs Fallback audit)
  const rawRecharts = usage.modules.has("recharts");
  const rawReactFlow = usage.modules.has("@xyflow/react");
  const rawFramerMotion = usage.modules.has("framer-motion");
  const rawD3 = [...usage.modules].some((name) => name === "d3" || name.startsWith("d3-"));

  if (rawRecharts) {
    results.warnings.push("⚠ Direct 'recharts' import detected: ensure <ChartLine> or standard Mosaic components are used unless custom fallback is needed");
  }

  if (rawReactFlow) {
    results.warnings.push("⚠ Direct '@xyflow/react' import detected: prefer <Graph> from @mosaic/ui");
  }

  if (rawFramerMotion) {
    results.warnings.push("⚠ Direct 'framer-motion' import detected: prefer <Particle> or <Animated> from @mosaic/ui");
  }

  if (rawD3) {
    results.warnings.push("⚠ Direct 'd3' import detected: prefer Mosaic semantic visualizations");
  }

  if (!rawRecharts && !rawReactFlow && !rawFramerMotion && !rawD3) {
    results.toolkit.push("✓ No raw third-party visualization/animation library imports");
  }

  // 3. UI and Simulation Controls Checks
  const simControls = ["Play", "Pause", "Step", "Reset", "SpeedControl", "ParameterControl", "StateInspector", "EventLog"];
  const foundControls = simControls.filter((c) => usage.components.has(c));

  if (foundControls.length >= 3) {
    results.toolkit.push(`✓ Simulation controls detected (${foundControls.join(", ")})`);
  } else {
    results.warnings.push(`⚠ Few simulation controls found (${foundControls.join(", ") || "none"})`);
  }

  // 4. Visualization Components Checks
  const visualComponents = ["ChartLine", "CurveExplorer", "LineFit", "ClusterStage", "Chart", "Graph", "Node", "Edge", "Timeline", "Diagram", "Particle", "Flow", "Heatmap", "Equation"];
  const foundVisuals = visualComponents.filter((c) => usage.components.has(c));

  if (foundVisuals.length > 0) {
    results.toolkit.push(`✓ Mosaic visualization components detected (${foundVisuals.join(", ")})`);
  } else {
    results.warnings.push("⚠ No standard Mosaic visualization components detected");
  }

  // 5. Educational Components Checks
  const eduComponents = ["Explanation", "Formula", "CodeBlock", "Question", "Hint", "Quiz", "PredictionCheck", "ChoiceQuestion", "LessonOutcome"];
  const foundEdu = eduComponents.filter((c) => usage.components.has(c));

  for (const comp of eduComponents) {
    if (foundEdu.includes(comp)) {
      results.education.push(`✓ <${comp}> detected`);
    } else {
      results.education.push(`- <${comp}> not present`);
    }
  }

  // Structural learner-experience signals only. Presence checks cannot judge
  // whether content is understandable, well timed, or pedagogically effective.
  const explanationCount = count("Explanation");
  const questionCount = count("Question") + count("PredictionCheck") + count("ChoiceQuestion");
  const hintCount = count("Hint");
  const quizCount = count("Quiz");
  const hasOptionalDisclosure = usage.elements.has("details");
  const hasLiveFeedbackRegion = usage.attributes.has("aria-live");
  results.learnerExperience.push(`Explanations: ${explanationCount}; prediction/question components: ${questionCount}; hints: ${hintCount}; quizzes: ${quizCount}`);
  results.learnerExperience.push(`${hasOptionalDisclosure ? "✓" : "-"} Optional disclosure section detected`);
  results.learnerExperience.push(`${hasLiveFeedbackRegion ? "✓" : "-"} Live feedback region detected`);

  return results;
}

function main() {
  const targetPath = process.argv[2] || path.join("apps", "web", "src", "BinarySearchLesson.tsx");
  const resolvedPath = path.resolve(process.cwd(), targetPath);

  if (!fs.existsSync(resolvedPath)) {
    console.error(`\nError: Lesson source file not found at: ${resolvedPath}\n`);
    console.error("Usage: node evaluation/scripts/evaluate-lesson.mjs [path-to-lesson.tsx]\n");
    process.exit(1);
  }

  const sourceCode = fs.readFileSync(resolvedPath, "utf-8");

  console.log("\n==================================================");
  console.log("Mosaic Lesson Static Evaluation");
  console.log("==================================================");
  console.log(`Target: ${path.relative(process.cwd(), resolvedPath)}\n`);

  const results = evaluateLesson(sourceCode, resolvedPath);

  // Print Results
  console.log("Architecture");
  console.log("------------");
  results.architecture.forEach((msg) => console.log(msg));
  if (results.criticalErrors.length > 0) {
    results.criticalErrors.forEach((msg) => console.log(msg));
  }

  console.log("\nToolkit & Visuals");
  console.log("-----------------");
  results.toolkit.forEach((msg) => console.log(msg));

  console.log("\nEducational Scaffolding");
  console.log("-----------------------");
  results.education.forEach((msg) => console.log(msg));

  console.log("\nLearner Experience (Structural Signals Only)");
  console.log("---------------------------------------------");
  results.learnerExperience.forEach((msg) => console.log(msg));

  if (results.warnings.length > 0) {
    console.log("\nNotices & Potential Anti-Patterns");
    console.log("---------------------------------");
    results.warnings.forEach((msg) => console.log(msg));
  }

  console.log("\nManual Rubric Checklist (See evaluation/rubric.md)");
  console.log("---------------------------------------------------");
  console.log("[ ] A. Simulation Correctness: State separation, declarative transitions vs onStep");
  console.log("[ ] B. Toolkit Usage: Semantic Mosaic components used effectively");
  console.log("[ ] C. Educational Correctness: Mathematical explanation accurately reflects visuals");
  console.log("[ ] C. Learner Experience: Beginner opening, progressive disclosure, useful predictions and feedback, aligned quiz");
  console.log("[ ] D. Visual & Interaction: Clear visual focus, meaningful state distinction, clear next action, responsive access");
  console.log("[ ] E. Technical Quality: Zero console errors, clean local execution");
  console.log("Note: structural signals do not score teaching quality; review categories C and D manually.");

  console.log("\n==================================================");
  if (results.criticalErrors.length > 0) {
    console.log("Status: FAILED (Critical architectural requirements missing)");
    console.log("==================================================\n");
    process.exit(1);
  } else if (results.warnings.length > 0) {
    console.log("Status: PASSED WITH ADVISORIES (Proceed to manual rubric review)");
    console.log("==================================================\n");
    process.exit(0);
  } else {
    console.log("Status: PASSED (Clean structural evaluation)");
    console.log("==================================================\n");
    process.exit(0);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
