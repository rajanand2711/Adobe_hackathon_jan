import addOnUISdk, { ColorPickerEvent, ColorPickerPlacement } from "https://new.express.adobe.com/static/add-on-sdk/sdk.js";

addOnUISdk.ready.then(async () => {
    console.log("addOnUISdk is ready for use.");

    // Get the UI runtime.
    const { runtime } = addOnUISdk.instance;

    // Get the proxy object, which is required
    // to call the APIs defined in the Document Sandbox runtime
    // i.e., in the `code.js` file of this add-on.
    const sandboxProxy = await runtime.apiProxy("documentSandbox");

    const imageUpload = document.getElementById("imageUpload");
    const colorBar = document.getElementById("colorBar");
    const importButton = document.getElementById("importButton");
    const loadingState = document.getElementById("loadingState");
    const paletteSection = document.getElementById("paletteSection");
    const colorPalette = document.getElementById("colorPalette");
    const textColorRecommendation = document.getElementById("textColorRecommendation");
    const applyPaletteButton = document.getElementById("applyPaletteButton");
    const applyPaletteSection = document.getElementById("applyPaletteSection");
    const backgroundColorSelect = document.getElementById("backgroundColorSelect");
    
    // Text mode elements
    const workMode = document.getElementById("workModeSelect");
    const imageModeSection = document.getElementById("imageModeSection");
    const textModeSection = document.getElementById("textModeSection");
    const textInput = document.getElementById("textInput");
    const textFont = document.getElementById("textFont");
    const textSize = document.getElementById("textSize");
    const textSizeValue = document.getElementById("textSizeValue");
    const textBold = document.getElementById("textBold");
    const textItalic = document.getElementById("textItalic");
    const textUnderline = document.getElementById("textUnderline");
    const textShadow = document.getElementById("textShadow");
    const addTextButton = document.getElementById("addTextButton");
    const textPreview = document.getElementById("textPreview");
    
    // Store extracted palette data
    let currentPalette = null;
    let currentPercentages = null;
    let recommendedTextColor = null;
    let originalPalette = null; // Store original for mood transformations
    let currentMood = null;
    let modifiedPalette = null;
    let originalImageData = null; // Store original image for preview
    let previewCanvas = null;
    let previewCtx = null;
    let colorHexElements = {}; // Store hex elements for updates
    let gradientModeActive = false; // Track if gradient mode is active
    let currentWorkMode = "image"; // Track current work mode
    let selectedTextColorIndex = 0; // Track selected color for text
    let textGradientModeActive = false; // Track if text gradient is active
    
    if (!imageUpload) {
        console.error("Image upload element not found!");
        return;
    }
    
    // Work mode switcher
    if (workMode) {
        workMode.addEventListener("change", (e) => {
            currentWorkMode = e.target.value;
            if (currentWorkMode === "image") {
                imageModeSection.style.display = "block";
                textModeSection.style.display = "none";
                // Show palette if it exists
                if (currentPalette) {
                    paletteSection.style.display = "block";
                }
            } else {
                imageModeSection.style.display = "none";
                textModeSection.style.display = "block";
                // Show palette for text mode
                if (currentPalette) {
                    paletteSection.style.display = "block";
                } else {
                    // Create a default palette for text if no image was analyzed
                    createDefaultPaletteForText();
                }
            }
        });
    }
    
    // Text size slider update
    if (textSize && textSizeValue) {
        textSize.addEventListener("input", (e) => {
            textSizeValue.textContent = e.target.value + "px";
            updateTextPreview();
        });
    }
    
    // Update text preview when properties change
    function updateTextPreview() {
        if (!textPreview || !textInput) return;
        
        const text = textInput.value.trim() || "Preview";
        const fontSize = textSize ? parseInt(textSize.value) : 48;
        const fontFamily = textFont ? textFont.value : "Arial";
        const isBold = textBold ? textBold.checked : false;
        const isItalic = textItalic ? textItalic.checked : false;
        const isUnderline = textUnderline ? textUnderline.checked : false;
        const hasShadow = textShadow ? textShadow.checked : false;
        
        // Get selected color
        const paletteToUse = modifiedPalette || currentPalette || originalPalette;
        let colorHex = "#000000";
        if (paletteToUse && paletteToUse.length > 0) {
            const colorIndex = selectedTextColorIndex < paletteToUse.length ? selectedTextColorIndex : 0;
            const [r, g, b] = paletteToUse[colorIndex];
            colorHex = rgbToHex(r, g, b);
        }
        
        // Build preview styles
        let styleStr = `font-size: ${fontSize}px; font-family: "${fontFamily}", sans-serif; color: ${colorHex}; `;
        if (isBold) styleStr += "font-weight: bold; ";
        if (isItalic) styleStr += "font-style: italic; ";
        if (isUnderline) styleStr += "text-decoration: underline; ";
        if (hasShadow) styleStr += "text-shadow: 2px 2px 4px rgba(0,0,0,0.3); ";
        
        textPreview.innerHTML = `<span style="${styleStr}">${text}</span>`;
    }
    
    // Add event listeners for text preview updates
    if (textInput) {
        textInput.addEventListener("input", updateTextPreview);
    }
    if (textFont) {
        textFont.addEventListener("change", updateTextPreview);
    }
    if (textBold) {
        textBold.addEventListener("change", updateTextPreview);
    }
    if (textItalic) {
        textItalic.addEventListener("change", updateTextPreview);
    }
    if (textUnderline) {
        textUnderline.addEventListener("change", updateTextPreview);
    }
    if (textShadow) {
        textShadow.addEventListener("change", updateTextPreview);
    }
    if (!colorBar) {
        console.error("Color bar element not found!");
        return;
    }
    if (!importButton) {
        console.error("Import button element not found!");
        return;
    }
    
    console.log("Elements found, setting up event listener...");

    // Helper function to calculate color distance
    function colorDistance(rgb1, rgb2) {
        const [r1, g1, b1] = rgb1;
        const [r2, g2, b2] = rgb2;
        return Math.sqrt(
            Math.pow(r2 - r1, 2) + Math.pow(g2 - g1, 2) + Math.pow(b2 - b1, 2)
        );
    }

    // Helper function to find closest dominant color for a pixel
    function findClosestColor(pixelRgb, dominantColors) {
        let minDistance = Infinity;
        let closestIndex = 0;
        
        dominantColors.forEach((color, index) => {
            const distance = colorDistance(pixelRgb, color);
            if (distance < minDistance) {
                minDistance = distance;
                closestIndex = index;
            }
        });
        
        return closestIndex;
    }

    // Function to calculate color percentages from pixel data
    async function calculateColorPercentages(image, dominantColors) {
        return new Promise((resolve) => {
            const canvas = document.createElement("canvas");
            const ctx = canvas.getContext("2d");
            
            canvas.width = image.naturalWidth;
            canvas.height = image.naturalHeight;
            ctx.drawImage(image, 0, 0);
            
            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const pixels = imageData.data;
            const colorCounts = new Array(dominantColors.length).fill(0);
            const totalPixels = canvas.width * canvas.height;
            
            // Sample pixels (every 10th pixel for performance)
            const sampleRate = 10;
            let sampledPixels = 0;
            
            for (let i = 0; i < pixels.length; i += 4 * sampleRate) {
                const r = pixels[i];
                const g = pixels[i + 1];
                const b = pixels[i + 2];
                const pixelRgb = [r, g, b];
                
                const closestIndex = findClosestColor(pixelRgb, dominantColors);
                colorCounts[closestIndex]++;
                sampledPixels++;
            }
            
            // Calculate percentages
            const percentages = colorCounts.map(count => 
                (count / sampledPixels) * 100
            );
            
            resolve(percentages);
        });
    }

    // Function to convert RGB to hex
    function rgbToHex(r, g, b) {
        return "#" + [r, g, b].map(x => {
            const hex = x.toString(16);
            return hex.length === 1 ? "0" + hex : hex;
        }).join("").toUpperCase();
    }

    // Function to determine if color is light or dark (for text contrast)
    function isLightColor(r, g, b) {
        const brightness = (r * 299 + g * 587 + b * 114) / 1000;
        return brightness > 128;
    }

    // Calculate average brightness of palette
    function calculateAverageBrightness(palette) {
        let totalBrightness = 0;
        palette.forEach(([r, g, b]) => {
            totalBrightness += (r * 299 + g * 587 + b * 114) / 1000;
        });
        return totalBrightness / palette.length;
    }

    // Simple color quantization using median cut algorithm
    function quantizeColors(pixels, colorCount) {
        // Create color buckets
        const buckets = [pixels];
        const finalColors = [];

        // Split buckets until we have enough colors
        while (buckets.length < colorCount && buckets.length > 0) {
            const bucket = buckets.shift();
            if (bucket.length === 0) continue;

            // Find the color channel with the greatest range
            let rMin = 255, rMax = 0;
            let gMin = 255, gMax = 0;
            let bMin = 255, bMax = 0;

            bucket.forEach(pixel => {
                const [r, g, b] = pixel;
                rMin = Math.min(rMin, r);
                rMax = Math.max(rMax, r);
                gMin = Math.min(gMin, g);
                gMax = Math.max(gMax, g);
                bMin = Math.min(bMin, b);
                bMax = Math.max(bMax, b);
            });

            const rRange = rMax - rMin;
            const gRange = gMax - gMin;
            const bRange = bMax - bMin;

            // Sort by the channel with the greatest range
            let sortChannel = 0; // 0 = R, 1 = G, 2 = B
            if (gRange > rRange && gRange > bRange) {
                sortChannel = 1;
            } else if (bRange > rRange) {
                sortChannel = 2;
            }

            bucket.sort((a, b) => a[sortChannel] - b[sortChannel]);

            // Split at median
            const median = Math.floor(bucket.length / 2);
            buckets.push(bucket.slice(0, median));
            buckets.push(bucket.slice(median));
        }

        // Calculate average color for each bucket
        buckets.forEach(bucket => {
            if (bucket.length === 0) return;

            let rSum = 0, gSum = 0, bSum = 0;
            bucket.forEach(pixel => {
                rSum += pixel[0];
                gSum += pixel[1];
                bSum += pixel[2];
            });

            finalColors.push([
                Math.round(rSum / bucket.length),
                Math.round(gSum / bucket.length),
                Math.round(bSum / bucket.length)
            ]);
        });

        // If we don't have enough colors, fill with additional colors from the image
        if (finalColors.length < colorCount) {
            const allPixels = [];
            for (let i = 0; i < pixels.length; i += 100) { // Sample every 100th pixel
                allPixels.push(pixels[i]);
            }
            
            // Use k-means clustering for remaining colors
            const remaining = colorCount - finalColors.length;
            for (let i = 0; i < remaining && allPixels.length > 0; i++) {
                const randomIndex = Math.floor(Math.random() * allPixels.length);
                finalColors.push(allPixels[randomIndex]);
            }
        }

        return finalColors.slice(0, colorCount);
    }

    // Extract dominant colors from image using canvas
    async function extractDominantColors(image, colorCount = 5) {
        return new Promise((resolve) => {
            const canvas = document.createElement("canvas");
            const ctx = canvas.getContext("2d");
            
            // Resize image for faster processing (max 200px on longest side)
            const maxSize = 200;
            let width = image.naturalWidth;
            let height = image.naturalHeight;
            
            if (width > height) {
                if (width > maxSize) {
                    height = (height / width) * maxSize;
                    width = maxSize;
                }
            } else {
                if (height > maxSize) {
                    width = (width / height) * maxSize;
                    height = maxSize;
                }
            }
            
            canvas.width = width;
            canvas.height = height;
            ctx.drawImage(image, 0, 0, width, height);
            
            const imageData = ctx.getImageData(0, 0, width, height);
            const pixels = imageData.data;
            const pixelArray = [];
            
            // Extract pixel colors (sample every 4th pixel for performance)
            for (let i = 0; i < pixels.length; i += 16) { // Every 4th pixel (RGBA = 4 bytes)
                const r = pixels[i];
                const g = pixels[i + 1];
                const b = pixels[i + 2];
                const a = pixels[i + 3];
                
                // Skip transparent pixels
                if (a > 128) {
                    pixelArray.push([r, g, b]);
                }
            }
            
            // Quantize colors
            const dominantColors = quantizeColors(pixelArray, colorCount);
            resolve(dominantColors);
        });
    }

    // Function to copy HEX to clipboard
    async function copyToClipboard(text) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch (err) {
            // Fallback for older browsers
            const textArea = document.createElement("textarea");
            textArea.value = text;
            textArea.style.position = "fixed";
            textArea.style.opacity = "0";
            document.body.appendChild(textArea);
            textArea.select();
            try {
                document.execCommand('copy');
                document.body.removeChild(textArea);
                return true;
            } catch (err) {
                document.body.removeChild(textArea);
                return false;
            }
        }
    }

    // Function to display color palette
    function displayColorPalette(palette, percentages) {
        colorPalette.innerHTML = "";
        
        // Sort by percentage (descending)
        const sortedIndices = percentages
            .map((p, i) => ({ p, i }))
            .sort((a, b) => b.p - a.p)
            .map(item => item.i);
        
        sortedIndices.forEach((index) => {
            const [r, g, b] = palette[index];
            const percentage = percentages[index];
            const hexColor = rgbToHex(r, g, b);
            
            const colorItem = document.createElement("div");
            colorItem.className = "color-item";
            
            const swatch = document.createElement("div");
            swatch.className = "color-swatch";
            swatch.style.backgroundColor = hexColor;
            swatch.title = `RGB(${r}, ${g}, ${b}) - Click to change color`;
            swatch.style.cursor = "pointer";
            swatch.dataset.colorIndex = index;
            
            const info = document.createElement("div");
            info.className = "color-info";
            
            const hex = document.createElement("input");
            hex.type = "text";
            hex.className = "color-hex";
            hex.id = `color-hex-${index}`;
            hex.value = hexColor;
            hex.style.fontFamily = "'Courier New', monospace";
            hex.style.fontSize = "14px";
            hex.style.fontWeight = "600";
            hex.style.color = "#333";
            hex.style.border = "1px solid #ddd";
            hex.style.borderRadius = "4px";
            hex.style.padding = "4px 8px";
            hex.style.width = "100%";
            hex.style.maxWidth = "100px";
            hex.dataset.colorIndex = index;
            // Store reference for updates
            colorHexElements[index] = hex;
            
            // Make HEX editable
            hex.addEventListener("blur", (e) => {
                const newHex = e.target.value.trim();
                if (/^#[0-9A-Fa-f]{6}$/.test(newHex)) {
                    updateColorFromHex(index, newHex);
                } else {
                    // Reset to original if invalid
                    const paletteToUse = modifiedPalette || currentPalette || originalPalette;
                    if (paletteToUse && paletteToUse[index]) {
                        const [r, g, b] = paletteToUse[index];
                        hex.value = rgbToHex(r, g, b);
                    }
                }
            });
            
            hex.addEventListener("keypress", (e) => {
                if (e.key === "Enter") {
                    e.target.blur();
                }
            });
            
            // Make swatch clickable - color picker for image mode, color selection for text mode
            swatch.addEventListener("click", () => {
                if (currentWorkMode === "image") {
                    openColorPicker(index, hexColor);
                } else if (currentWorkMode === "text") {
                    // Select color for text
                    selectedTextColorIndex = index;
                    // Update visual selection
                    document.querySelectorAll(".color-swatch").forEach(s => {
                        if (s !== swatch) {
                            s.style.border = "2px solid #ddd";
                            s.style.boxShadow = "0 2px 4px rgba(0,0,0,0.1)";
                        }
                    });
                    swatch.style.border = "3px solid #1473e6";
                    swatch.style.boxShadow = "0 0 0 2px rgba(20, 115, 230, 0.2)";
                    // Update text preview with selected color
                    updateTextPreview();
                }
            });
            
            const perc = document.createElement("div");
            perc.className = "color-percentage";
            perc.textContent = `${percentage.toFixed(1)}%`;
            
            const colorNum = document.createElement("div");
            colorNum.className = "color-number";
            colorNum.style.fontSize = "11px";
            colorNum.style.color = "#999";
            colorNum.style.marginTop = "2px";
            colorNum.textContent = `Color #${index + 1}`;
            
            info.appendChild(hex);
            info.appendChild(perc);
            info.appendChild(colorNum);
            
            const copyBtn = document.createElement("button");
            copyBtn.className = "copy-button";
            copyBtn.textContent = "Copy HEX";
            copyBtn.onclick = async () => {
                const success = await copyToClipboard(hexColor);
                if (success) {
                    copyBtn.textContent = "Copied!";
                    copyBtn.classList.add("copied");
                    setTimeout(() => {
                        copyBtn.textContent = "Copy HEX";
                        copyBtn.classList.remove("copied");
                    }, 2000);
                }
            };
            
            colorItem.appendChild(swatch);
            colorItem.appendChild(info);
            colorItem.appendChild(copyBtn);
            
            colorPalette.appendChild(colorItem);
        });
        
        // Add gradient option at the end (only for image mode)
        if (currentWorkMode === "image") {
            const gradientItem = document.createElement("div");
            gradientItem.className = "color-item";
            gradientItem.style.background = "linear-gradient(90deg, " + palette.map(([r, g, b]) => rgbToHex(r, g, b)).join(", ") + ")";
            gradientItem.style.position = "relative";
            gradientItem.style.overflow = "hidden";
            
            const gradientSwatch = document.createElement("div");
            gradientSwatch.className = "color-swatch";
            gradientSwatch.style.background = "linear-gradient(90deg, " + palette.map(([r, g, b]) => rgbToHex(r, g, b)).join(", ") + ")";
            gradientSwatch.style.cursor = "pointer";
            gradientSwatch.style.border = gradientModeActive ? "3px solid #1473e6" : "2px solid #ddd";
            gradientSwatch.style.boxShadow = gradientModeActive ? "0 0 0 2px rgba(20, 115, 230, 0.2)" : "0 2px 4px rgba(0,0,0,0.1)";
            gradientSwatch.title = "Click to apply gradient effect using all palette colors";
        
        const gradientInfo = document.createElement("div");
        gradientInfo.className = "color-info";
        
        const gradientLabel = document.createElement("div");
        gradientLabel.style.fontSize = "14px";
        gradientLabel.style.fontWeight = "600";
        gradientLabel.style.color = "#333";
        gradientLabel.textContent = "🌈 Gradient";
        
        const gradientDesc = document.createElement("div");
        gradientDesc.style.fontSize = "11px";
        gradientDesc.style.color = "#666";
        gradientDesc.style.marginTop = "2px";
        gradientDesc.textContent = "Apply gradient using all colors";
        
        gradientInfo.appendChild(gradientLabel);
        gradientInfo.appendChild(gradientDesc);
        
        // Function to update gradient UI state
        const updateGradientUI = () => {
            gradientSwatch.style.border = gradientModeActive ? "3px solid #1473e6" : "2px solid #ddd";
            gradientSwatch.style.boxShadow = gradientModeActive ? "0 0 0 2px rgba(20, 115, 230, 0.2)" : "0 2px 4px rgba(0,0,0,0.1)";
            gradientBtn.textContent = gradientModeActive ? "Active" : "Apply";
            gradientBtn.style.backgroundColor = gradientModeActive ? "#4caf50" : "#f0f0f0";
            gradientBtn.style.color = gradientModeActive ? "white" : "#333";
            gradientBtn.style.borderColor = gradientModeActive ? "#4caf50" : "#ccc";
        };
        
        // Click handler for gradient
        gradientSwatch.addEventListener("click", () => {
            gradientModeActive = !gradientModeActive;
            updateGradientUI();
            updatePreview();
        });
        
        const gradientBtn = document.createElement("button");
        gradientBtn.className = "copy-button";
        updateGradientUI();
        gradientBtn.onclick = () => {
            gradientModeActive = !gradientModeActive;
            updateGradientUI();
            updatePreview();
        };
        
            gradientItem.appendChild(gradientSwatch);
            gradientItem.appendChild(gradientInfo);
            gradientItem.appendChild(gradientBtn);
            
            colorPalette.appendChild(gradientItem);
        } else if (currentWorkMode === "text") {
            // Add text gradient option for text mode
            const textGradientItem = document.createElement("div");
            textGradientItem.className = "color-item";
            textGradientItem.style.background = "linear-gradient(90deg, " + palette.map(([r, g, b]) => rgbToHex(r, g, b)).join(", ") + ")";
            textGradientItem.style.position = "relative";
            textGradientItem.style.overflow = "hidden";
            
            const textGradientSwatch = document.createElement("div");
            textGradientSwatch.className = "color-swatch";
            textGradientSwatch.style.background = "linear-gradient(90deg, " + palette.map(([r, g, b]) => rgbToHex(r, g, b)).join(", ") + ")";
            textGradientSwatch.style.cursor = "pointer";
            textGradientSwatch.style.border = textGradientModeActive ? "3px solid #1473e6" : "2px solid #ddd";
            textGradientSwatch.style.boxShadow = textGradientModeActive ? "0 0 0 2px rgba(20, 115, 230, 0.2)" : "0 2px 4px rgba(0,0,0,0.1)";
            textGradientSwatch.title = "Click to apply gradient to text using all palette colors";
            
            const textGradientInfo = document.createElement("div");
            textGradientInfo.className = "color-info";
            
            const textGradientLabel = document.createElement("div");
            textGradientLabel.style.fontSize = "14px";
            textGradientLabel.style.fontWeight = "600";
            textGradientLabel.style.color = "#333";
            textGradientLabel.textContent = "🌈 Text Gradient";
            
            const textGradientDesc = document.createElement("div");
            textGradientDesc.style.fontSize = "11px";
            textGradientDesc.style.color = "#666";
            textGradientDesc.style.marginTop = "2px";
            textGradientDesc.textContent = "Apply gradient to text";
            
            textGradientInfo.appendChild(textGradientLabel);
            textGradientInfo.appendChild(textGradientDesc);
            
            const updateTextGradientUI = () => {
                textGradientSwatch.style.border = textGradientModeActive ? "3px solid #1473e6" : "2px solid #ddd";
                textGradientSwatch.style.boxShadow = textGradientModeActive ? "0 0 0 2px rgba(20, 115, 230, 0.2)" : "0 2px 4px rgba(0,0,0,0.1)";
                textGradientBtn.textContent = textGradientModeActive ? "Active" : "Apply";
                textGradientBtn.style.backgroundColor = textGradientModeActive ? "#4caf50" : "#f0f0f0";
                textGradientBtn.style.color = textGradientModeActive ? "white" : "#333";
                textGradientBtn.style.borderColor = textGradientModeActive ? "#4caf50" : "#ccc";
            };
            
            textGradientSwatch.addEventListener("click", () => {
                textGradientModeActive = !textGradientModeActive;
                updateTextGradientUI();
            });
            
            const textGradientBtn = document.createElement("button");
            textGradientBtn.className = "copy-button";
            updateTextGradientUI();
            textGradientBtn.onclick = () => {
                textGradientModeActive = !textGradientModeActive;
                updateTextGradientUI();
            };
            
            textGradientItem.appendChild(textGradientSwatch);
            textGradientItem.appendChild(textGradientInfo);
            textGradientItem.appendChild(textGradientBtn);
            
            colorPalette.appendChild(textGradientItem);
        }
    }
    
    // Create default palette for text mode
    function createDefaultPaletteForText() {
        // Create a default colorful palette
        const defaultPalette = [
            [255, 0, 0],     // Red
            [0, 255, 0],     // Green
            [0, 0, 255],     // Blue
            [255, 255, 0],   // Yellow
            [255, 0, 255],   // Magenta
            [0, 255, 255],   // Cyan
            [128, 0, 128],   // Purple
            [255, 165, 0]    // Orange
        ];
        const defaultPercentages = new Array(defaultPalette.length).fill(100 / defaultPalette.length);
        
        currentPalette = defaultPalette;
        originalPalette = JSON.parse(JSON.stringify(defaultPalette));
        currentPercentages = defaultPercentages;
        modifiedPalette = null;
        
        displayColorPalette(defaultPalette, defaultPercentages);
        updateBackgroundColorSelector(defaultPalette, defaultPercentages);
        updateColorBar(defaultPalette, defaultPercentages);
        paletteSection.style.display = "block";
    }
    
    // Function to open color picker for a specific color
    function openColorPicker(colorIndex, currentHex) {
        const swatch = document.querySelector(`[data-color-index="${colorIndex}"].color-swatch`);
        if (!swatch) return;
        
        // Convert HEX to number format for initialColor (remove # and convert)
        const hexWithoutHash = currentHex.replace('#', '');
        const hexNumber = parseInt(hexWithoutHash, 16);
        
        addOnUISdk.app.showColorPicker(swatch, {
            title: `Edit Color #${colorIndex + 1}`,
            initialColor: hexNumber,
            placement: ColorPickerPlacement.right,
            disableAlphaChannel: true
        });
        
        // Listen for color change
        const colorChangeHandler = (event) => {
            const newHex = event.detail.color;
            updateColorFromHex(colorIndex, newHex);
        };
        
        const closeHandler = () => {
            swatch.removeEventListener(ColorPickerEvent.colorChange, colorChangeHandler);
            swatch.removeEventListener(ColorPickerEvent.close, closeHandler);
        };
        
        swatch.addEventListener(ColorPickerEvent.colorChange, colorChangeHandler);
        swatch.addEventListener(ColorPickerEvent.close, closeHandler);
    }
    
    // Function to update color from HEX value
    function updateColorFromHex(colorIndex, hexValue) {
        // Remove # if present and ensure uppercase
        let hex = hexValue.replace('#', '').toUpperCase();
        
        // Handle 8-digit HEX (with alpha) - take first 6 digits
        if (hex.length === 8) {
            hex = hex.slice(0, 6);
        }
        
        if (!/^[0-9A-F]{6}$/.test(hex)) {
            console.error("Invalid HEX color:", hexValue);
            return;
        }
        
        // Convert HEX to RGB
        const r = parseInt(hex.slice(0, 2), 16);
        const g = parseInt(hex.slice(2, 4), 16);
        const b = parseInt(hex.slice(4, 6), 16);
        const newColor = [r, g, b];
        
        // Update the palette
        if (!modifiedPalette) {
            modifiedPalette = JSON.parse(JSON.stringify(originalPalette || currentPalette));
        }
        modifiedPalette[colorIndex] = newColor;
        
        // Update display
        updatePaletteDisplay(modifiedPalette);
        
        // Update swatch and hex input
        const swatch = document.querySelector(`[data-color-index="${colorIndex}"].color-swatch`);
        if (swatch) {
            swatch.style.backgroundColor = `#${hex}`;
        }
        if (colorHexElements[colorIndex]) {
            colorHexElements[colorIndex].value = `#${hex}`;
        }
        
        // Update color bar at top
        updateColorBar(modifiedPalette, currentPercentages);
    }
    
    // Update color bar display
    function updateColorBar(palette, percentages) {
        if (!palette || !percentages) return;
        
        colorBar.innerHTML = "";
        palette.forEach((color, index) => {
            const [r, g, b] = color;
            const percentage = percentages[index];
            const hexColor = rgbToHex(r, g, b);
            const textColor = isLightColor(r, g, b) ? "#000000" : "#FFFFFF";
            
            const segment = document.createElement("div");
            segment.className = "color-segment";
            segment.style.backgroundColor = hexColor;
            segment.style.color = textColor;
            segment.style.width = `${percentage}%`;
            segment.style.minWidth = percentage > 0 ? "40px" : "0";
            segment.textContent = `${percentage.toFixed(1)}%`;
            segment.title = `RGB(${r}, ${g}, ${b}) - ${hexColor}`;
            
            colorBar.appendChild(segment);
        });
    }

    // Function to detect mood based on colors
    function detectMood(palette) {
        let totalHue = 0;
        let totalSaturation = 0;
        let totalBrightness = 0;
        let count = 0;

        palette.forEach(([r, g, b]) => {
            // Convert RGB to HSL for better mood detection
            const max = Math.max(r, g, b) / 255;
            const min = Math.min(r, g, b) / 255;
            const lightness = (max + min) / 2;
            const delta = max - min;
            
            let hue = 0;
            if (delta !== 0) {
                if (max === r / 255) {
                    hue = ((g / 255 - b / 255) / delta) % 6;
                } else if (max === g / 255) {
                    hue = (b / 255 - r / 255) / delta + 2;
                } else {
                    hue = (r / 255 - g / 255) / delta + 4;
                }
                hue *= 60;
            }
            
            const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1));
            
            totalHue += hue;
            totalSaturation += saturation;
            totalBrightness += lightness;
            count++;
        });

        const avgHue = totalHue / count;
        const avgSaturation = totalSaturation / count;
        const avgLightness = totalBrightness / count;

        // Determine mood based on color characteristics
        if (avgLightness < 0.3) {
            return "Dark";
        } else if (avgHue >= 0 && avgHue < 60 || avgHue >= 300) {
            return avgSaturation > 0.5 ? "Warm" : "Neutral";
        } else if (avgHue >= 60 && avgHue < 180) {
            return avgSaturation > 0.5 ? "Cool" : "Neutral";
        } else if (avgHue >= 180 && avgHue < 300) {
            return avgSaturation > 0.5 ? "Cool" : "Neutral";
        }
        return "Neutral";
    }

    // Function to calculate recommended text color (for background apply)
    function calculateRecommendedTextColor(palette) {
        const avgBrightness = calculateAverageBrightness(palette);
        const isDark = avgBrightness < 128;
        recommendedTextColor = isDark ? "#FFFFFF" : "#000000";
        return recommendedTextColor;
    }

    // Handle file upload
    imageUpload.addEventListener("change", async (event) => {
        console.log("File selected");
        const file = event.target.files[0];
        if (!file || !file.type.startsWith("image/")) {
            console.log("Invalid file type");
            return;
        }

        // Show loading state
        loadingState.style.display = "block";
        paletteSection.style.display = "none";
        colorBar.innerHTML = "";
        importButton.disabled = true;
        imageUpload.disabled = true;

        const reader = new FileReader();
        reader.onload = async (e) => {
            const img = new Image();
            
            img.style.display = "none";
            img.style.position = "absolute";
            img.style.visibility = "hidden";
            document.body.appendChild(img);
            
            img.onload = async () => {
                try {
                    console.log("Image loaded, extracting colors...");
                    console.log("Image dimensions:", img.naturalWidth, "x", img.naturalHeight);
                    
                    // Extract dominant colors using our custom algorithm
                    const palette = await extractDominantColors(img, 5);
                    console.log("Palette extracted:", palette);
                    
                    if (!palette || palette.length === 0) {
                        throw new Error("Failed to extract palette");
                    }
                    
                    // Calculate color percentages
                    const percentages = await calculateColorPercentages(img, palette);
                    console.log("Percentages calculated:", percentages);
                    
                    // Store palette data
                    currentPalette = palette;
                    originalPalette = JSON.parse(JSON.stringify(palette)); // Deep copy for mood transformations
                    currentPercentages = percentages;
                    modifiedPalette = null;
                    currentMood = null;
                    
                    // Store original image data for preview
                    const tempCanvas = document.createElement("canvas");
                    tempCanvas.width = img.naturalWidth;
                    tempCanvas.height = img.naturalHeight;
                    const tempCtx = tempCanvas.getContext("2d");
                    tempCtx.drawImage(img, 0, 0);
                    originalImageData = tempCtx.getImageData(0, 0, tempCanvas.width, tempCanvas.height);
                    
                    // Setup preview canvas
                    setupPreviewCanvas(img);
                    
                    // Remove temporary image from DOM
                    document.body.removeChild(img);
                    
                    // Hide loading state
                    loadingState.style.display = "none";
                    
                    // Display palette
                    displayColorPalette(palette, percentages);
                    
                    // Calculate recommended text color (for background apply)
                    calculateRecommendedTextColor(palette);
                    
                    // Show palette section and apply button
                    paletteSection.style.display = "block";
                    applyPaletteSection.style.display = "block";
                    
                    // Populate background color selector
                    updateBackgroundColorSelector(palette, percentages);
                    
                    // Re-enable buttons
                    importButton.disabled = false;
                    imageUpload.disabled = false;
                    
                    // Also update the old color bar for backward compatibility
                    colorBar.innerHTML = "";
                    palette.forEach((color, index) => {
                        const [r, g, b] = color;
                        const percentage = percentages[index];
                        const hexColor = rgbToHex(r, g, b);
                        const textColor = isLightColor(r, g, b) ? "#000000" : "#FFFFFF";
                        
                        const segment = document.createElement("div");
                        segment.className = "color-segment";
                        segment.style.backgroundColor = hexColor;
                        segment.style.color = textColor;
                        segment.style.width = `${percentage}%`;
                        segment.style.minWidth = percentage > 0 ? "40px" : "0";
                        segment.textContent = `${percentage.toFixed(1)}%`;
                        segment.title = `RGB(${r}, ${g}, ${b}) - ${hexColor}`;
                        
                        colorBar.appendChild(segment);
                    });
                } catch (error) {
                    console.error("Error extracting colors:", error);
                    // Remove temporary image if still in DOM
                    if (img.parentNode) {
                        document.body.removeChild(img);
                    }
                    loadingState.style.display = "none";
                    colorBar.innerHTML = `<div style='padding: 16px; color: red;'>Error: ${error.message}. Please try another image.</div>`;
                    importButton.disabled = false;
                    imageUpload.disabled = false;
                }
            };
            
            img.onerror = (error) => {
                console.error("Image load error:", error);
                if (img.parentNode) {
                    document.body.removeChild(img);
                }
                loadingState.style.display = "none";
                colorBar.innerHTML = "<div style='padding: 16px; color: red;'>Failed to load image. Please try another image.</div>";
                importButton.disabled = false;
                imageUpload.disabled = false;
            };
            
            img.src = e.target.result;
        };
        
        reader.onerror = (error) => {
            console.error("FileReader error:", error);
            loadingState.style.display = "none";
            colorBar.innerHTML = "<div style='padding: 16px; color: red;'>Failed to read file. Please try another image.</div>";
            importButton.disabled = false;
            imageUpload.disabled = false;
        };
        
        reader.readAsDataURL(file);
    });

    // Handle import button click
    importButton.addEventListener("click", async () => {
        try {
            // Check if a file was selected
            if (!imageUpload.files || imageUpload.files.length === 0) {
                alert("Please select an image file first.");
                return;
            }

            const file = imageUpload.files[0];
            
            // Validate file type
            if (!file.type.startsWith("image/")) {
                alert("Please select a valid image file.");
                return;
            }

            // Convert file to Blob
            const blob = new Blob([file], { type: file.type });
            
            // Add image to the document using Adobe Express SDK
            await addOnUISdk.app.document.addImage(blob);
            
            console.log("Image successfully imported to the document.");
        } catch (error) {
            console.error("Error importing image:", error);
            alert(`Failed to import image: ${error.message || "Unknown error"}`);
        }
    });

    // Handle apply palette button click - will be replaced by new handler below

    // ========== MOOD-BASED DESIGN ASSISTANT ==========
    
    // Get mood control elements
    const moodButtons = document.querySelectorAll('.mood-button');
    const calmControls = document.getElementById('calmControls');
    const energeticControls = document.getElementById('energeticControls');
    const professionalControls = document.getElementById('professionalControls');
    const calmSliders = document.getElementById('calmSliders');
    const intensitySlider = document.getElementById('intensitySlider');
    const energeticSuggestions = document.getElementById('energeticSuggestions');
    const professionalSuggestions = document.getElementById('professionalSuggestions');

    // Professional color palettes (lighter, aesthetic colors)
    const professionalPalettes = {
        corporate: [
            { name: "Sky Blue", hex: "#87CEEB", rgb: [135, 206, 235] },
            { name: "Light Gray", hex: "#D3D3D3", rgb: [211, 211, 211] },
            { name: "Powder Blue", hex: "#B0E0E6", rgb: [176, 224, 230] },
            { name: "Mint Green", hex: "#98FB98", rgb: [152, 251, 152] },
            { name: "Lavender", hex: "#E6E6FA", rgb: [230, 230, 250] }
        ],
        modern: [
            { name: "Soft Peach", hex: "#FFDAB9", rgb: [255, 218, 185] },
            { name: "Light Cyan", hex: "#E0FFFF", rgb: [224, 255, 255] },
            { name: "Pale Green", hex: "#98FB98", rgb: [152, 251, 152] },
            { name: "Light Pink", hex: "#FFB6C1", rgb: [255, 182, 193] },
            { name: "Ivory", hex: "#FFFFF0", rgb: [255, 255, 240] }
        ],
        elegant: [
            { name: "Rose Gold", hex: "#E8B4B8", rgb: [232, 180, 184] },
            { name: "Periwinkle", hex: "#CCCCFF", rgb: [204, 204, 255] },
            { name: "Sage Green", hex: "#9CAF88", rgb: [156, 175, 136] },
            { name: "Blush", hex: "#FFE4E1", rgb: [255, 228, 225] },
            { name: "Cream", hex: "#FFFDD0", rgb: [255, 253, 208] }
        ]
    };

    // Function to lighten a color
    function lightenColor(rgb, amount) {
        const [r, g, b] = rgb;
        const factor = amount / 100; // amount is 0-100
        return [
            Math.min(255, Math.round(r + (255 - r) * factor)),
            Math.min(255, Math.round(g + (255 - g) * factor)),
            Math.min(255, Math.round(b + (255 - b) * factor))
        ];
    }

    // Function to increase color intensity
    function intensifyColor(rgb, intensity) {
        const [r, g, b] = rgb;
        const factor = intensity / 100; // intensity is 0-100
        // Increase saturation and contrast
        const avg = (r + g + b) / 3;
        return [
            Math.min(255, Math.max(0, Math.round(avg + (r - avg) * (1 + factor)))),
            Math.min(255, Math.max(0, Math.round(avg + (g - avg) * (1 + factor)))),
            Math.min(255, Math.max(0, Math.round(avg + (b - avg) * (1 + factor))))
        ];
    }

    // Function to darken a color (for deep colors)
    function darkenColor(rgb, amount) {
        const [r, g, b] = rgb;
        const factor = amount / 100;
        return [
            Math.max(0, Math.round(r * (1 - factor))),
            Math.max(0, Math.round(g * (1 - factor))),
            Math.max(0, Math.round(b * (1 - factor)))
        ];
    }

    // Function to update palette display
    function updatePaletteDisplay(palette) {
        displayColorPalette(palette, currentPercentages);
        currentPalette = palette;
        updateBackgroundColorSelector(palette, currentPercentages);
        updateColorBar(palette, currentPercentages);
        updatePreview(); // Update preview when palette changes
        
        // Update duo-tone controls if they're visible
        const applyMode = document.getElementById("applyMode");
        if (applyMode && applyMode.value === "duotone") {
            setupDuotoneControls();
        }
    }
    
    // Setup preview canvas
    function setupPreviewCanvas(img) {
        const previewCanvas = document.getElementById("imagePreview");
        if (!previewCanvas) return;
        
        previewCanvas.width = img.naturalWidth;
        previewCanvas.height = img.naturalHeight;
        const ctx = previewCanvas.getContext("2d");
        ctx.drawImage(img, 0, 0);
        
        // Store canvas reference
        window.previewCanvas = previewCanvas;
        window.previewCtx = ctx;
        
        // Show preview section
        const previewSection = document.getElementById("previewSection");
        if (previewSection) {
            previewSection.style.display = "block";
        }
        updatePreview();
    }
    
    // Update preview based on current settings
    function updatePreview() {
        if (!originalImageData || !window.previewCtx) return;
        
        const grayscaleToggle = document.getElementById("grayscaleToggle");
        const applyMode = document.getElementById("applyMode");
        const isGrayscale = grayscaleToggle ? grayscaleToggle.checked : false;
        const mode = applyMode ? applyMode.value : "background";
        
        // Create a copy of image data
        const imageData = new ImageData(
            new Uint8ClampedArray(originalImageData.data),
            originalImageData.width,
            originalImageData.height
        );
        
        const paletteToUse = modifiedPalette || currentPalette || originalPalette;
        
        if (mode === "duotone" && paletteToUse) {
            applyDuotoneEffect(imageData, paletteToUse);
        } else if (mode === "image" && paletteToUse) {
            applyColorReplacement(imageData, paletteToUse);
        }
        
        if (isGrayscale) {
            applyGrayscale(imageData);
        }
        
        // Apply gradient effect if active
        if (gradientModeActive && paletteToUse && paletteToUse.length > 0) {
            applyGradientEffect(imageData, paletteToUse);
        }
        
        window.previewCtx.putImageData(imageData, 0, 0);
    }
    
    // Apply gradient effect to image
    function applyGradientEffect(imageData, colors) {
        if (!colors || colors.length === 0) return;
        
        const data = imageData.data;
        const width = imageData.width;
        const height = imageData.height;
        
        // Create gradient stops for smooth transition
        const numStops = colors.length;
        const stopPositions = colors.map((_, i) => i / (numStops - 1 || 1));
        
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                // Calculate position (0-1) - using horizontal position for gradient
                const position = x / width;
                
                // Find which two colors to interpolate between
                let startIdx = 0;
                let endIdx = numStops - 1;
                
                for (let i = 0; i < numStops - 1; i++) {
                    if (position >= stopPositions[i] && position <= stopPositions[i + 1]) {
                        startIdx = i;
                        endIdx = i + 1;
                        break;
                    }
                }
                
                // Calculate interpolation factor
                const startPos = stopPositions[startIdx];
                const endPos = stopPositions[endIdx];
                const factor = endPos === startPos ? 0 : (position - startPos) / (endPos - startPos);
                
                // Interpolate between colors
                const [r1, g1, b1] = colors[startIdx];
                const [r2, g2, b2] = colors[endIdx];
                
                const r = Math.round(r1 + (r2 - r1) * factor);
                const g = Math.round(g1 + (g2 - g1) * factor);
                const b = Math.round(b1 + (b2 - b1) * factor);
                
                // Get pixel index
                const idx = (y * width + x) * 4;
                
                // Blend gradient color with original pixel based on brightness
                const origR = data[idx];
                const origG = data[idx + 1];
                const origB = data[idx + 2];
                const origBrightness = (0.299 * origR + 0.587 * origG + 0.114 * origB) / 255;
                
                // Apply gradient color with brightness modulation
                data[idx] = Math.round(r * origBrightness);
                data[idx + 1] = Math.round(g * origBrightness);
                data[idx + 2] = Math.round(b * origBrightness);
                // Alpha stays the same
            }
        }
    }
    
    // Apply grayscale to image data
    function applyGrayscale(imageData) {
        const data = imageData.data;
        for (let i = 0; i < data.length; i += 4) {
            const gray = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
            data[i] = gray;     // R
            data[i + 1] = gray; // G
            data[i + 2] = gray; // B
            // Alpha stays the same
        }
    }
    
    // Apply duo-tone/multi-tone effect
    function applyDuotoneEffect(imageData, colors) {
        if (!colors || colors.length < 2) return;
        
        const data = imageData.data;
        const numColors = Math.min(colors.length, 5); // Max 5 colors
        
        for (let i = 0; i < data.length; i += 4) {
            // Calculate brightness (0-1)
            const brightness = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
            
            // Map brightness to color index
            const colorIndex = Math.floor(brightness * (numColors - 1));
            const nextIndex = Math.min(colorIndex + 1, numColors - 1);
            const t = (brightness * (numColors - 1)) - colorIndex;
            
            // Interpolate between two colors
            const [r1, g1, b1] = colors[colorIndex];
            const [r2, g2, b2] = colors[nextIndex];
            
            data[i] = Math.round(r1 + (r2 - r1) * t);     // R
            data[i + 1] = Math.round(g1 + (g2 - g1) * t); // G
            data[i + 2] = Math.round(b1 + (b2 - b1) * t); // B
            // Alpha stays the same
        }
    }
    
    // Apply color replacement to image
    function applyColorReplacement(imageData, newPalette) {
        if (!originalPalette || !newPalette) return;
        
        const data = imageData.data;
        
        for (let i = 0; i < data.length; i += 4) {
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];
            
            // Find closest color in original palette
            let minDistance = Infinity;
            let closestIndex = 0;
            
            originalPalette.forEach((color, index) => {
                const distance = colorDistance([r, g, b], color);
                if (distance < minDistance) {
                    minDistance = distance;
                    closestIndex = index;
                }
            });
            
            // Replace with corresponding color from new palette
            if (closestIndex < newPalette.length) {
                const [newR, newG, newB] = newPalette[closestIndex];
                data[i] = newR;
                data[i + 1] = newG;
                data[i + 2] = newB;
            }
        }
    }

    // Function to update background color selector
    function updateBackgroundColorSelector(palette, percentages) {
        backgroundColorSelect.innerHTML = '';
        
        // Sort by percentage (descending) for better UX
        const sortedIndices = percentages
            .map((p, i) => ({ p, i }))
            .sort((a, b) => b.p - a.p);
        
        sortedIndices.forEach(({ i, p }) => {
            const [r, g, b] = palette[i];
            const hexColor = rgbToHex(r, g, b);
            const option = document.createElement('option');
            option.value = i;
            option.textContent = `Color #${i + 1} - ${hexColor} (${p.toFixed(1)}%)`;
            option.style.backgroundColor = hexColor;
            backgroundColorSelect.appendChild(option);
        });
    }

    // Handle mood button clicks
    moodButtons.forEach(button => {
        button.addEventListener('click', () => {
            if (!originalPalette) return;

            // Remove active class from all buttons
            moodButtons.forEach(btn => btn.classList.remove('active'));
            button.classList.add('active');

            currentMood = button.dataset.mood;

            // Hide all controls
            calmControls.style.display = 'none';
            energeticControls.style.display = 'none';
            professionalControls.style.display = 'none';

            // Show appropriate controls
            if (currentMood === 'calm') {
                setupCalmMode();
            } else if (currentMood === 'energetic') {
                setupEnergeticMode();
            } else if (currentMood === 'professional') {
                setupProfessionalMode();
            }
        });
    });

    // Setup Calm Mode
    function setupCalmMode() {
        calmControls.style.display = 'block';
        calmSliders.innerHTML = '';

        originalPalette.forEach((color, index) => {
            const [r, g, b] = color;
            const hexColor = rgbToHex(r, g, b);
            const container = document.createElement('div');
            container.className = 'color-slider-container';

            const label = document.createElement('div');
            label.className = 'color-slider-label';
            const preview = document.createElement('div');
            preview.className = 'color-slider-preview';
            preview.style.backgroundColor = hexColor;
            label.appendChild(preview);
            label.appendChild(document.createTextNode(`Color ${index + 1}: ${hexColor}`));

            const slider = document.createElement('input');
            slider.type = 'range';
            slider.min = '0';
            slider.max = '100';
            slider.value = '0';
            slider.style.width = '100%';
            slider.dataset.colorIndex = index;

            const valueDisplay = document.createElement('div');
            valueDisplay.style.fontSize = '11px';
            valueDisplay.style.color = '#888';
            valueDisplay.style.marginTop = '4px';
            valueDisplay.textContent = 'Lightness: 0%';

            slider.addEventListener('input', (e) => {
                const lightness = parseInt(e.target.value);
                valueDisplay.textContent = `Lightness: ${lightness}%`;
                const lightened = lightenColor(originalPalette[index], lightness);
                const newHex = rgbToHex(lightened[0], lightened[1], lightened[2]);
                preview.style.backgroundColor = newHex;
                
                // Update the hex code in the main palette display
                if (colorHexElements[index]) {
                    colorHexElements[index].textContent = newHex;
                }
                
                // Update the palette
                if (!modifiedPalette) {
                    modifiedPalette = JSON.parse(JSON.stringify(originalPalette));
                }
                modifiedPalette[index] = lightened;
                updatePaletteDisplay(modifiedPalette);
            });

            container.appendChild(label);
            container.appendChild(slider);
            container.appendChild(valueDisplay);
            calmSliders.appendChild(container);
        });
    }

    // Setup Energetic Mode
    function setupEnergeticMode() {
        energeticControls.style.display = 'block';
        
        // Reset intensity slider
        intensitySlider.value = '50';
        
        // Generate deep color suggestions based on original palette
        energeticSuggestions.innerHTML = '<div style="font-size: 12px; margin-bottom: 8px; font-weight: 500;">Deep Color Suggestions:</div>';
        const suggestionPalette = document.createElement('div');
        suggestionPalette.className = 'suggestion-palette';

        originalPalette.forEach((color, index) => {
            // Create deep versions (darkened and intensified)
            const deep1 = darkenColor(color, 30);
            const deep2 = darkenColor(color, 50);
            const intense = intensifyColor(color, 80);

            [deep1, deep2, intense].forEach((deepColor, i) => {
                const swatch = document.createElement('div');
                swatch.className = 'suggestion-color';
                const hex = rgbToHex(deepColor[0], deepColor[1], deepColor[2]);
                swatch.style.backgroundColor = hex;
                swatch.title = hex;
                
                swatch.addEventListener('click', () => {
                    if (!modifiedPalette) {
                        modifiedPalette = JSON.parse(JSON.stringify(originalPalette));
                    }
                    modifiedPalette[index] = deepColor;
                    updatePaletteDisplay(modifiedPalette);
                });
                
                suggestionPalette.appendChild(swatch);
            });
        });

        energeticSuggestions.appendChild(suggestionPalette);

        // Intensity slider handler - remove old listeners first
        const newIntensitySlider = intensitySlider.cloneNode(true);
        intensitySlider.parentNode.replaceChild(newIntensitySlider, intensitySlider);
        
        newIntensitySlider.addEventListener('input', (e) => {
            const intensity = parseInt(e.target.value);
            modifiedPalette = originalPalette.map((color, idx) => {
                const intensified = intensifyColor(color, intensity);
                // Update hex code in display
                if (colorHexElements[idx]) {
                    colorHexElements[idx].textContent = rgbToHex(intensified[0], intensified[1], intensified[2]);
                }
                return intensified;
            });
            updatePaletteDisplay(modifiedPalette);
        });
    }

    // Setup Professional Mode
    function setupProfessionalMode() {
        professionalControls.style.display = 'block';
        professionalSuggestions.innerHTML = '';

        Object.entries(professionalPalettes).forEach(([paletteName, colors]) => {
            const paletteContainer = document.createElement('div');
            paletteContainer.style.marginBottom = '16px';
            paletteContainer.style.padding = '12px';
            paletteContainer.style.background = 'white';
            paletteContainer.style.borderRadius = '6px';
            paletteContainer.style.border = '1px solid #e0e0e0';

            const title = document.createElement('div');
            title.style.fontSize = '13px';
            title.style.fontWeight = '600';
            title.style.marginBottom = '8px';
            title.style.textTransform = 'capitalize';
            title.textContent = `${paletteName} Palette:`;

            const paletteDisplay = document.createElement('div');
            paletteDisplay.className = 'suggestion-palette';

            colors.forEach(color => {
                const swatch = document.createElement('div');
                swatch.className = 'suggestion-color';
                swatch.style.backgroundColor = color.hex;
                swatch.title = `${color.name}: ${color.hex}`;
                
                swatch.addEventListener('click', () => {
                    // Replace current palette with professional palette
                    modifiedPalette = colors.map(c => c.rgb);
                    // Adjust percentages to match (equal distribution)
                    currentPercentages = new Array(colors.length).fill(100 / colors.length);
                    updatePaletteDisplay(modifiedPalette);
                });
                
                paletteDisplay.appendChild(swatch);
            });

            paletteContainer.appendChild(title);
            paletteContainer.appendChild(paletteDisplay);
            professionalSuggestions.appendChild(paletteContainer);
        });
    }

    // Setup preview controls
    const grayscaleToggle = document.getElementById("grayscaleToggle");
    const applyMode = document.getElementById("applyMode");
    
    if (grayscaleToggle) {
        grayscaleToggle.addEventListener("change", () => {
            updatePreview();
        });
    }
    
    if (applyMode) {
        applyMode.addEventListener("change", (e) => {
            const mode = e.target.value;
            const colorReplacementSection = document.getElementById("colorReplacementSection");
            const duotoneSection = document.getElementById("duotoneSection");
            
            if (mode === "image") {
                if (colorReplacementSection) colorReplacementSection.style.display = "block";
                if (duotoneSection) duotoneSection.style.display = "none";
                setupColorReplacementControls();
            } else if (mode === "duotone") {
                if (colorReplacementSection) colorReplacementSection.style.display = "none";
                if (duotoneSection) duotoneSection.style.display = "block";
                setupDuotoneControls();
            } else {
                if (colorReplacementSection) colorReplacementSection.style.display = "none";
                if (duotoneSection) duotoneSection.style.display = "none";
            }
            updatePreview();
        });
    }
    
    // Setup color replacement controls
    function setupColorReplacementControls() {
        const controls = document.getElementById("colorReplacementControls");
        if (!controls || !originalPalette) return;
        
        controls.innerHTML = "";
        
        originalPalette.forEach((color, index) => {
            const [r, g, b] = color;
            const hexColor = rgbToHex(r, g, b);
            
            const control = document.createElement("div");
            control.style.display = "flex";
            control.style.alignItems = "center";
            control.style.gap = "8px";
            control.style.marginBottom = "8px";
            control.style.padding = "8px";
            control.style.background = "#f9f9f9";
            control.style.borderRadius = "4px";
            
            const swatch = document.createElement("div");
            swatch.style.width = "30px";
            swatch.style.height = "30px";
            swatch.style.borderRadius = "4px";
            swatch.style.backgroundColor = hexColor;
            swatch.style.border = "1px solid #ddd";
            
            const label = document.createElement("span");
            label.style.fontSize = "11px";
            label.textContent = `Color #${index + 1} →`;
            
            const moodSelect = document.createElement("select");
            moodSelect.style.padding = "4px 8px";
            moodSelect.style.border = "1px solid #ccc";
            moodSelect.style.borderRadius = "4px";
            moodSelect.style.fontSize = "11px";
            moodSelect.innerHTML = `
                <option value="keep">Keep Original</option>
                <option value="calm">Calm (Lighten)</option>
                <option value="energetic">Energetic (Intensify)</option>
                <option value="professional">Professional</option>
            `;
            moodSelect.dataset.colorIndex = index;
            
            moodSelect.addEventListener("change", () => {
                updateColorReplacement();
            });
            
            control.appendChild(swatch);
            control.appendChild(label);
            control.appendChild(moodSelect);
            controls.appendChild(control);
        });
    }
    
    // Update color replacement
    function updateColorReplacement() {
        if (!originalPalette) return;
        
        const controls = document.getElementById("colorReplacementControls");
        if (!controls) return;
        const selects = controls.querySelectorAll("select");
        
        modifiedPalette = originalPalette.map((color, index) => {
            const select = Array.from(selects).find(s => parseInt(s.dataset.colorIndex) === index);
            if (!select) return color;
            
            const mood = select.value;
            if (mood === "keep") return color;
            if (mood === "calm") return lightenColor(color, 50);
            if (mood === "energetic") return intensifyColor(color, 80);
            if (mood === "professional") {
                return professionalPalettes.corporate[0].rgb;
            }
            return color;
        });
        
        updatePaletteDisplay(modifiedPalette);
    }
    
    // Setup duo-tone controls
    function setupDuotoneControls() {
        const controls = document.getElementById("duotoneControls");
        if (!controls) return;
        
        // Store currently selected colors before clearing
        const existingCheckboxes = controls.querySelectorAll("input[type='checkbox']:checked");
        const selectedIndices = Array.from(existingCheckboxes).map(cb => parseInt(cb.dataset.colorIndex));
        
        controls.innerHTML = "";
        
        const paletteToUse = modifiedPalette || currentPalette || originalPalette;
        if (!paletteToUse) return;
        
        const colorCheckboxes = document.createElement("div");
        colorCheckboxes.style.display = "flex";
        colorCheckboxes.style.flexWrap = "wrap";
        colorCheckboxes.style.gap = "8px";
        colorCheckboxes.style.marginBottom = "12px";
        
        paletteToUse.forEach((color, index) => {
            const [r, g, b] = color;
            const hexColor = rgbToHex(r, g, b);
            
            const checkboxContainer = document.createElement("label");
            checkboxContainer.style.display = "flex";
            checkboxContainer.style.alignItems = "center";
            checkboxContainer.style.gap = "6px";
            checkboxContainer.style.cursor = "pointer";
            checkboxContainer.style.padding = "6px 10px";
            checkboxContainer.style.background = "#f9f9f9";
            checkboxContainer.style.borderRadius = "4px";
            checkboxContainer.style.border = "2px solid #ddd";
            
            const checkbox = document.createElement("input");
            checkbox.type = "checkbox";
            // Preserve selection if indices still valid, otherwise default to first 2
            if (selectedIndices.length > 0 && selectedIndices.includes(index)) {
                checkbox.checked = true;
            } else if (selectedIndices.length === 0 && index < 2) {
                checkbox.checked = true;
            } else {
                checkbox.checked = false;
            }
            checkbox.dataset.colorIndex = index;
            checkbox.style.cursor = "pointer";
            
            const swatch = document.createElement("div");
            swatch.style.width = "20px";
            swatch.style.height = "20px";
            swatch.style.borderRadius = "3px";
            swatch.style.backgroundColor = hexColor;
            swatch.style.border = "1px solid #ccc";
            
            const label = document.createElement("span");
            label.style.fontSize = "11px";
            label.textContent = `#${index + 1}`;
            
            checkboxContainer.appendChild(checkbox);
            checkboxContainer.appendChild(swatch);
            checkboxContainer.appendChild(label);
            colorCheckboxes.appendChild(checkboxContainer);
            
            checkbox.addEventListener("change", () => {
                updateDuotonePreview();
            });
        });
        
        controls.appendChild(colorCheckboxes);
        updateDuotonePreview();
    }
    
    // Update duo-tone preview
    function updateDuotonePreview() {
        const controls = document.getElementById("duotoneControls");
        if (!controls) return;
        
        const checkboxes = controls.querySelectorAll("input[type='checkbox']:checked");
        const selectedColors = Array.from(checkboxes)
            .map(cb => {
                const index = parseInt(cb.dataset.colorIndex);
                const paletteToUse = modifiedPalette || currentPalette || originalPalette;
                return paletteToUse[index];
            })
            .filter(c => c);
        
        if (selectedColors.length >= 2) {
            window.duotoneColors = selectedColors;
            updatePreview();
        }
    }
    
    // Modify applyDuotoneEffect to use selected colors
    const originalApplyDuotone = applyDuotoneEffect;
    applyDuotoneEffect = function(imageData, colors) {
        if (window.duotoneColors && window.duotoneColors.length >= 2) {
            return originalApplyDuotone(imageData, window.duotoneColors);
        }
        return originalApplyDuotone(imageData, colors);
    };
    
    // Add text button handler
    if (addTextButton) {
        addTextButton.addEventListener("click", async () => {
            try {
                const text = textInput ? textInput.value.trim() : "";
                if (!text) {
                    alert("Please enter some text.");
                    return;
                }
                
                const paletteToUse = modifiedPalette || currentPalette || originalPalette;
                if (!paletteToUse || paletteToUse.length === 0) {
                    alert("No color palette available. Please select colors first.");
                    return;
                }
                
                // Get text properties
                const fontSize = textSize ? parseInt(textSize.value) : 48;
                const fontFamily = textFont ? textFont.value : "Arial";
                const isBold = textBold ? textBold.checked : false;
                const isItalic = textItalic ? textItalic.checked : false;
                const isUnderline = textUnderline ? textUnderline.checked : false;
                const hasShadow = textShadow ? textShadow.checked : false;
                
                // Get selected color or use first color
                const colorIndex = selectedTextColorIndex < paletteToUse.length ? selectedTextColorIndex : 0;
                const [r, g, b] = paletteToUse[colorIndex];
                
                // Create text with gradient if enabled
                if (textGradientModeActive) {
                    await sandboxProxy.createTextWithGradient({
                        text: text,
                        fontSize: fontSize,
                        fontFamily: fontFamily,
                        isBold: isBold,
                        isItalic: isItalic,
                        isUnderline: isUnderline,
                        shadowOffsetX: hasShadow ? 2 : 0,
                        shadowOffsetY: hasShadow ? 2 : 0,
                        colors: paletteToUse
                    });
                } else {
                    await sandboxProxy.createText({
                        text: text,
                        fontSize: fontSize,
                        fontFamily: fontFamily,
                        isBold: isBold,
                        isItalic: isItalic,
                        isUnderline: isUnderline,
                        shadowOffsetX: hasShadow ? 2 : 0,
                        shadowOffsetY: hasShadow ? 2 : 0,
                        color: { red: r / 255, green: g / 255, blue: b / 255, alpha: 1 }
                    });
                }
                
                console.log("Text successfully added to document.");
            } catch (error) {
                console.error("Error adding text:", error);
                alert(`Failed to add text: ${error.message || "Unknown error"}`);
            }
        });
    }
    
    // Update apply button to handle preview image
    if (applyPaletteButton) {
        // Remove any existing listeners
        const newButton = applyPaletteButton.cloneNode(true);
        applyPaletteButton.parentNode.replaceChild(newButton, applyPaletteButton);
        const applyPaletteButtonNew = document.getElementById("applyPaletteButton");
        
        applyPaletteButtonNew.addEventListener("click", async (e) => {
            const applyModeEl = document.getElementById("applyMode");
            const mode = applyModeEl ? applyModeEl.value : "background";
            
            if (mode === "background") {
            // Original background apply logic
            try {
                const paletteToApply = modifiedPalette || currentPalette;
                if (!paletteToApply || !paletteToApply.length || !recommendedTextColor) {
                    alert("Please analyze an image first.");
                    return;
                }
                const selectedIndex = parseInt(backgroundColorSelect.value);
                const [r, g, b] = paletteToApply[selectedIndex];
                const normalizedR = r / 255;
                const normalizedG = g / 255;
                const normalizedB = b / 255;
                const textColorHex = recommendedTextColor;
                const textR = parseInt(textColorHex.slice(1, 3), 16);
                const textG = parseInt(textColorHex.slice(3, 5), 16);
                const textB = parseInt(textColorHex.slice(5, 7), 16);
                await sandboxProxy.applyPaletteToPage({
                    backgroundColor: { red: normalizedR, green: normalizedG, blue: normalizedB, alpha: 1 },
                    textColor: { red: textR / 255, green: textG / 255, blue: textB / 255, alpha: 1 }
                });
                console.log("Palette successfully applied to page.");
            } catch (error) {
                console.error("Error applying palette:", error);
                alert(`Failed to apply palette: ${error.message || "Unknown error"}`);
            }
        } else {
            // Apply preview image to page
            try {
                if (!window.previewCanvas) {
                    alert("No preview available. Please analyze an image first.");
                    return;
                }
                window.previewCanvas.toBlob(async (blob) => {
                    try {
                        await addOnUISdk.app.document.addImage(blob);
                        console.log("Preview image successfully applied to the document.");
                    } catch (error) {
                        console.error("Error applying preview image:", error);
                        alert(`Failed to apply image: ${error.message || "Unknown error"}`);
                    }
                }, "image/png");
            } catch (error) {
                console.error("Error converting preview:", error);
                alert(`Failed to apply preview: ${error.message || "Unknown error"}`);
            }
            }
        });
    }
});
