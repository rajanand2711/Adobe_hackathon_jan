import addOnSandboxSdk from "add-on-sdk-document-sandbox";
import { editor, colorUtils, constants, fonts } from "express-document-sdk";

// Get the document sandbox runtime.
const { runtime } = addOnSandboxSdk.instance;

function start() {
    // APIs to be exposed to the UI runtime
    // i.e., to the `index.html` file of this add-on.
    const sandboxApi = {
        createRectangle: () => {
            const rectangle = editor.createRectangle();

            // Define rectangle dimensions.
            rectangle.width = 240;
            rectangle.height = 180;

            // Define rectangle position.
            rectangle.translation = { x: 10, y: 10 };

            // Define rectangle color.
            const color = { red: 0.32, green: 0.34, blue: 0.89, alpha: 1 };

            // Fill the rectangle with the color.
            const rectangleFill = editor.makeColorFill(color);
            rectangle.fill = rectangleFill;

            // Add the rectangle to the document.
            const insertionParent = editor.context.insertionParent;
            insertionParent.children.append(rectangle);
        },
        applyPaletteToPage: (colors) => {
            try {
                // Get the current artboard (page background)
                const currentPage = editor.context.currentPage;
                const currentArtboard = currentPage.artboards.first;
                
                if (!currentArtboard) {
                    throw new Error("No artboard found");
                }

                // Set artboard background color
                const backgroundColor = colorUtils.fromRGB(
                    colors.backgroundColor.red,
                    colors.backgroundColor.green,
                    colors.backgroundColor.blue,
                    colors.backgroundColor.alpha
                );
                currentArtboard.fill = editor.makeColorFill(backgroundColor);

                // Apply text color to all text nodes in the artboard
                const textColor = colorUtils.fromRGB(
                    colors.textColor.red,
                    colors.textColor.green,
                    colors.textColor.blue,
                    colors.textColor.alpha
                );

                // Find all text nodes in the artboard
                function applyTextColorToNode(node) {
                    if (node.type === constants.SceneNodeType.text) {
                        try {
                            // Apply color to all text in the node
                            node.fullContent.applyCharacterStyles(
                                { color: textColor },
                                { start: 0, length: node.fullContent.text.length }
                            );
                        } catch (error) {
                            console.warn("Could not apply text color to node:", error);
                        }
                    }
                    
                    // Recursively process children
                    if (node.allChildren) {
                        for (const child of node.allChildren) {
                            applyTextColorToNode(child);
                        }
                    }
                }

                // Apply text color to all text nodes
                for (const child of currentArtboard.allChildren) {
                    applyTextColorToNode(child);
                }

                console.log("Palette applied successfully");
            } catch (error) {
                console.error("Error applying palette:", error);
                throw error;
            }
        },
        createText: async (options) => {
            try {
                const textNode = editor.createText(options.text);
                const insertionParent = editor.context.insertionParent;
                
                if (!insertionParent) {
                    throw new Error("No insertion parent available");
                }
                
                // Get artboard dimensions for positioning
                const artboard = editor.context.currentPage.artboards.first;
                const centerX = artboard ? artboard.width / 2 : 400;
                const centerY = artboard ? artboard.height / 2 : 400;
                
                // Position text at center using translation
                textNode.translation = { x: centerX, y: centerY };
                
                // Apply styles
                const color = colorUtils.fromRGB(
                    options.color.red,
                    options.color.green,
                    options.color.blue,
                    options.color.alpha || 1
                );
                
                // Prepare character styles
                const characterStyles = {
                    fontSize: options.fontSize || 48,
                    color: color
                };
                
                // Apply font family if provided
                if (options.fontFamily) {
                    try {
                        // Map common font names to PostScript names
                        const fontMap = {
                            "Arial": "ArialMT",
                            "Times New Roman": "TimesNewRomanPSMT",
                            "Courier New": "CourierNewPSMT",
                            "Georgia": "Georgia",
                            "Verdana": "Verdana",
                            "Brush Script MT": "BrushScriptMT",
                            "Comic Sans MS": "ComicSansMS",
                            "Lucida Handwriting": "LucidaHandwriting",
                            "Bradley Hand": "BradleyHandITCTT",
                            "Kalam": "Kalam-Regular",
                            "Caveat": "Caveat-Regular",
                            "Dancing Script": "DancingScript-Regular",
                            "Pacifico": "Pacifico",
                            "Satisfy": "Satisfy"
                        };
                        
                        const postscriptName = fontMap[options.fontFamily] || "ArialMT";
                        const font = fonts.fromPostscriptName(postscriptName);
                        if (font) {
                            characterStyles.font = font;
                        }
                    } catch (fontError) {
                        console.warn("Font not available:", options.fontFamily, fontError);
                    }
                }
                
                // Apply text styles
                if (options.isBold) {
                    characterStyles.fontWeight = 700;
                }
                if (options.isItalic) {
                    characterStyles.fontStyle = "italic";
                }
                if (options.isUnderline) {
                    characterStyles.underline = true;
                }
                if (options.shadowOffsetX !== undefined && options.shadowOffsetY !== undefined) {
                    // Note: Adobe Express doesn't directly support text shadows, but we can simulate with stroke
                    // For now, we'll just note it - text shadow might need special handling
                    characterStyles.baselineShift = 0;
                }
                
                textNode.fullContent.applyCharacterStyles(
                    characterStyles,
                    {
                        start: 0,
                        length: options.text.length
                    }
                );
                
                // Add to document
                insertionParent.children.append(textNode);
                console.log("Text created successfully at position:", textNode.translation);
            } catch (error) {
                console.error("Error creating text:", error);
                throw error;
            }
        },
        createTextWithGradient: async (options) => {
            try {
                const textNode = editor.createText(options.text);
                const insertionParent = editor.context.insertionParent;
                
                if (!insertionParent) {
                    throw new Error("No insertion parent available");
                }
                
                // Get artboard dimensions for positioning
                const artboard = editor.context.currentPage.artboards.first;
                const centerX = artboard ? artboard.width / 2 : 400;
                const centerY = artboard ? artboard.height / 2 : 400;
                
                // Position text at center using translation
                textNode.translation = { x: centerX, y: centerY };
                
                // Apply gradient colors to text character by character
                const textLength = options.text.length;
                const numColors = options.colors.length;
                
                if (numColors === 0) {
                    throw new Error("No colors provided for gradient");
                }
                
                // Base character styles (applied to all characters)
                const baseStyles = {
                    fontSize: options.fontSize || 48
                };
                
                // Apply font family if provided
                if (options.fontFamily) {
                    try {
                        const fontMap = {
                            "Arial": "ArialMT",
                            "Times New Roman": "TimesNewRomanPSMT",
                            "Courier New": "CourierNewPSMT",
                            "Georgia": "Georgia",
                            "Verdana": "Verdana",
                            "Brush Script MT": "BrushScriptMT",
                            "Comic Sans MS": "ComicSansMS",
                            "Lucida Handwriting": "LucidaHandwriting",
                            "Bradley Hand": "BradleyHandITCTT",
                            "Kalam": "Kalam-Regular",
                            "Caveat": "Caveat-Regular",
                            "Dancing Script": "DancingScript-Regular",
                            "Pacifico": "Pacifico",
                            "Satisfy": "Satisfy"
                        };
                        
                        const postscriptName = fontMap[options.fontFamily] || "ArialMT";
                        const font = fonts.fromPostscriptName(postscriptName);
                        if (font) {
                            baseStyles.font = font;
                        }
                    } catch (fontError) {
                        console.warn("Font not available:", options.fontFamily, fontError);
                    }
                }
                
                // Apply text styles
                if (options.isBold) {
                    baseStyles.fontWeight = 700;
                }
                if (options.isItalic) {
                    baseStyles.fontStyle = "italic";
                }
                if (options.isUnderline) {
                    baseStyles.underline = true;
                }
                
                for (let i = 0; i < textLength; i++) {
                    const position = textLength > 1 ? i / (textLength - 1) : 0;
                    const colorIndex = Math.floor(position * (numColors - 1));
                    const nextIndex = Math.min(colorIndex + 1, numColors - 1);
                    const factor = numColors > 1 ? (position * (numColors - 1)) - colorIndex : 0;
                    
                    const [r1, g1, b1] = options.colors[colorIndex];
                    const [r2, g2, b2] = options.colors[nextIndex];
                    
                    const r = Math.round(r1 + (r2 - r1) * factor);
                    const g = Math.round(g1 + (g2 - g1) * factor);
                    const b = Math.round(b1 + (b2 - b1) * factor);
                    
                    const color = colorUtils.fromRGB(r / 255, g / 255, b / 255, 1);
                    
                    textNode.fullContent.applyCharacterStyles(
                        {
                            ...baseStyles,
                            color: color
                        },
                        { start: i, length: 1 }
                    );
                }
                
                // Add to document
                insertionParent.children.append(textNode);
                console.log("Text with gradient created successfully at position:", textNode.translation);
            } catch (error) {
                console.error("Error creating text with gradient:", error);
                throw error;
            }
        }
    };

    // Expose `sandboxApi` to the UI runtime.
    runtime.exposeApi(sandboxApi);
}

start();
