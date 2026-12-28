// The list of tools. Add a tool by importing it and listing it here. Tools marked `dock` draw on top of the graph;
// the bar shows them in a group of their own.

import { createBucketTool } from './bucket.js';
import { createEraserTool } from './eraser.js';
import { createLaserTool } from './laser.js';
import { createLassoTool } from './lasso.js';
import { createLineTool } from './line.js';
import { createMarkerTool } from './marker.js';
import { createNodeTool } from './node.js';
import { createTrimTool } from './trim.js';

export const createTools = () => [createLassoTool(), createNodeTool(), createLineTool(), createTrimTool(), createLaserTool(), createMarkerTool(), createEraserTool(), createBucketTool()];
