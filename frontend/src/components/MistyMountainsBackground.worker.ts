import nightShader from "../shadertoy/mistyMountainsAtNigh/main?raw";

type WorkerMessage =
  | {
      type: "init";
      width: number;
      height: number;
      animate: boolean;
      visible: boolean;
    }
  | { type: "resize"; width: number; height: number }
  | { type: "motion"; enabled: boolean }
  | { type: "visibility"; visible: boolean };

const frameInterval = 1000 / 24;
const vertexShaderSource = `#version 300 es
void main() {
  vec2 positions[3] = vec2[3](
    vec2(-1.0, -1.0),
    vec2(3.0, -1.0),
    vec2(-1.0, 3.0)
  );
  gl_Position = vec4(positions[gl_VertexID], 0.0, 1.0);
}`;

let canvas: OffscreenCanvas | null = null;
let gl: WebGL2RenderingContext | null = null;
let program: WebGLProgram | null = null;
let vertexArray: WebGLVertexArrayObject | null = null;
let resolutionLocation: WebGLUniformLocation | null = null;
let timeLocation: WebGLUniformLocation | null = null;
let width = 0;
let height = 0;
let animationStart = 0;
let animate = true;
let visible = true;
let framePending = false;
let animationTimer: ReturnType<typeof setTimeout> | null = null;

function reportError(message: string) {
  globalThis.postMessage({ error: message });
}

function createShader(
  context: WebGL2RenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = context.createShader(type);
  if (!shader) return null;

  context.shaderSource(shader, source);
  context.compileShader(shader);

  if (!context.getShaderParameter(shader, context.COMPILE_STATUS)) {
    reportError(
      `Unable to compile misty mountains background shader: ${context.getShaderInfoLog(shader)}`,
    );
    context.deleteShader(shader);
    return null;
  }

  return shader;
}

function createProgram(): WebGLProgram | null {
  if (!gl) return null;

  const fragmentShaderSource = `#version 300 es
precision highp float;
precision highp int;

uniform vec3 iResolution;
uniform float iTime;
out vec4 fragmentColor;

${nightShader}

void main() {
  mainImage(fragmentColor, gl_FragCoord.xy);
}`;
  const vertexShader = createShader(gl, gl.VERTEX_SHADER, vertexShaderSource);
  const fragmentShader = createShader(
    gl,
    gl.FRAGMENT_SHADER,
    fragmentShaderSource,
  );

  if (!vertexShader || !fragmentShader) {
    if (vertexShader) gl.deleteShader(vertexShader);
    if (fragmentShader) gl.deleteShader(fragmentShader);
    return null;
  }

  const nextProgram = gl.createProgram();
  if (!nextProgram) {
    reportError("Unable to create misty mountains background shader program.");
    gl.deleteShader(vertexShader);
    gl.deleteShader(fragmentShader);
    return null;
  }

  gl.attachShader(nextProgram, vertexShader);
  gl.attachShader(nextProgram, fragmentShader);
  gl.linkProgram(nextProgram);
  gl.deleteShader(vertexShader);
  gl.deleteShader(fragmentShader);

  if (!gl.getProgramParameter(nextProgram, gl.LINK_STATUS)) {
    reportError(
      `Unable to link misty mountains background shader program: ${gl.getProgramInfoLog(nextProgram)}`,
    );
    gl.deleteProgram(nextProgram);
    return null;
  }

  return nextProgram;
}

function draw() {
  if (!gl || !canvas || !program || !vertexArray || framePending || !visible) {
    return;
  }

  framePending = true;
  const frameStarted = performance.now();
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.useProgram(program);
  gl.bindVertexArray(vertexArray);
  gl.uniform3f(resolutionLocation, width, height, 1);
  gl.uniform1f(timeLocation, (frameStarted - animationStart) / 1000);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  void createImageBitmap(canvas)
    .then((image) => {
      framePending = false;
      if (visible) {
        globalThis.postMessage({ image }, { transfer: [image] });
      } else {
        image.close();
      }

      if (animate && visible) {
        const renderDuration = performance.now() - frameStarted;
        const targetInterval = Math.max(frameInterval, renderDuration * 1.5);
        const delay = Math.max(0, targetInterval - renderDuration);
        animationTimer = setTimeout(draw, delay);
      }
    })
    .catch((error: unknown) => {
      framePending = false;
      animate = false;
      reportError(`Unable to transfer misty mountains background image: ${String(error)}`);
    });
}

function setBackground() {
  if (!gl) return;

  const nextProgram = createProgram();
  if (!nextProgram) return;

  if (program) gl.deleteProgram(program);
  program = nextProgram;
  resolutionLocation = gl.getUniformLocation(program, "iResolution");
  timeLocation = gl.getUniformLocation(program, "iTime");
  if (animationTimer !== null) {
    clearTimeout(animationTimer);
    animationTimer = null;
  }
  draw();
}

function initialize(message: Extract<WorkerMessage, { type: "init" }>) {
  width = message.width;
  height = message.height;
  animate = message.animate;
  visible = message.visible;
  animationStart = performance.now();
  canvas = new OffscreenCanvas(width, height);
  gl = canvas.getContext("webgl2", { alpha: true, antialias: false });

  if (!gl) {
    reportError("WebGL2 is unavailable; using the login screen fallback background.");
    return;
  }

  vertexArray = gl.createVertexArray();
  if (!vertexArray) {
    reportError("Unable to create misty mountains background vertex array.");
    return;
  }

  canvas.width = width;
  canvas.height = height;
  setBackground();
}

globalThis.addEventListener("message", (event: MessageEvent<WorkerMessage>) => {
  const message = event.data;
  if (message.type === "init") {
    initialize(message);
    return;
  }

  if (message.type === "motion") {
    animate = message.enabled;
    if (animationTimer !== null) {
      clearTimeout(animationTimer);
      animationTimer = null;
    }
    if (animate) draw();
    return;
  }

  if (message.type === "visibility") {
    visible = message.visible;
    if (!visible && animationTimer !== null) {
      clearTimeout(animationTimer);
      animationTimer = null;
    } else if (visible) {
      draw();
    }
    return;
  }

  width = message.width;
  height = message.height;
  if (!canvas) return;
  canvas.width = width;
  canvas.height = height;
  if (!animate) draw();
});
