const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = 5000;

app.use(cors());
app.use(express.json());

// Serve static files from frontend directory
app.use(express.static(path.join(__dirname, '..', 'frontend')));

const RUDE_WORDS = ['shit', 'bitch', 'idiot'];
const OFF_TOPIC_PATTERNS = ['chimpanzee', 'mother was a chimp', 'not about payment', 'not about translation'];

// Load examples data
function loadData() {
    const dataPath = path.join(__dirname, 'data', 'examples.json');
    const data = fs.readFileSync(dataPath, 'utf8');
    return JSON.parse(data);
}

function normalizeText(text) {
    return text.toLowerCase().trim().replace(/\s+/g, ' ');
}

function similarity(a, b) {
    const aNorm = normalizeText(a);
    const bNorm = normalizeText(b);
    
    // Simple similarity: count matching words
    const aWords = aNorm.split(' ');
    const bWords = bNorm.split(' ');
    const matches = aWords.filter(word => bWords.includes(word)).length;
    const totalWords = Math.max(aWords.length, bWords.length);
    
    return totalWords > 0 ? matches / totalWords : 0;
}

// Format text with markdown-like syntax: **bold**, *italic*, and preserve line breaks
function formatText(text) {
    if (!text) return '';
    
    // Convert actual newlines to <br>
    let formatted = text.replace(/\n/g, '<br>');
    
    // Convert **text** to <strong>text</strong> first (before single asterisks)
    // Use a placeholder to avoid conflicts
    const boldPlaceholder = '___BOLD_PLACEHOLDER___';
    const boldMatches = [];
    formatted = formatted.replace(/\*\*([^*]+)\*\*/g, (match, content) => {
        const placeholder = `${boldPlaceholder}${boldMatches.length}${boldPlaceholder}`;
        boldMatches.push(`<strong>${content}</strong>`);
        return placeholder;
    });
    
    // Convert *text* to <em>text</em> (only single asterisks)
    formatted = formatted.replace(/\*([^*\n]+?)\*/g, '<em>$1</em>');
    
    // Restore bold placeholders
    boldMatches.forEach((boldHtml, index) => {
        formatted = formatted.replace(`${boldPlaceholder}${index}${boldPlaceholder}`, boldHtml);
    });
    
    // Add line breaks before numbered points like (1), (2), etc. if not already there
    formatted = formatted.replace(/([^<]|^)\((\d+)\)/g, '<br><br>($2)');
    
    // Clean up multiple consecutive breaks (max 2)
    formatted = formatted.replace(/(<br>){3,}/g, '<br><br>');
    
    // Remove leading break
    formatted = formatted.replace(/^<br>/, '');
    
    return formatted;
}

function checkAnswer(userInput, correctAnswer, mistakePatterns, exerciseType) {
    const normalizedInput = normalizeText(userInput);
    const normalizedCorrect = normalizeText(correctAnswer);
    
    // Handle rude inputs
    for (const rude of RUDE_WORDS) {
        if (normalizedInput.includes(rude)) {
            return {
                status: 'incorrect',
                corrected: correctAnswer,
                explanation: 'No need to be rude. Please answer the example.'
            };
        }
    }

    // Handle obvious off-topic inputs
    for (const offTopic of OFF_TOPIC_PATTERNS) {
        if (normalizedInput.includes(offTopic)) {
            return {
                status: 'incorrect',
                corrected: correctAnswer,
                explanation: 'Please answer the actual example.'
            };
        }
    }

    // Check if correct
    if (normalizedInput === normalizedCorrect) {
        return { status: 'correct', message: 'Well done!' };
    }
    
    // Find all matching mistake patterns
    const matchingMistakes = [];
    for (const mistake of mistakePatterns) {
        const patternNorm = normalizeText(mistake.pattern);
        if (similarity(normalizedInput, patternNorm) > 0.7 || normalizedInput.includes(patternNorm) || patternNorm.includes(normalizedInput)) {
            matchingMistakes.push(mistake);
        }
    }
    
    // If 3 or more mistakes found, return them for user selection
    if (matchingMistakes.length >= 3) {
        return {
            status: 'multiple_mistakes',
            corrected: correctAnswer,
            mistakes: matchingMistakes.map(m => ({
                pattern: m.pattern,
                explanation: formatText(m.explanation)
            }))
        };
    }
    
    // If 1-2 mistakes, return the first one
    if (matchingMistakes.length > 0) {
        return {
            status: 'incorrect',
            corrected: correctAnswer,
            explanation: formatText(matchingMistakes[0].explanation)
        };
    }
    
    // If the answer is far from the target, nudge back to the example
    if (similarity(normalizedInput, normalizedCorrect) < 0.2) {
        return {
            status: 'incorrect',
            corrected: correctAnswer,
            explanation: 'Please answer the actual example.'
        };
    }

    // Generic wrong answer
    return {
        status: 'incorrect',
        corrected: correctAnswer,
        explanation: 'Your translation needs some adjustments. Try again!'
    };
}

// Get available levels and exercise types
app.get('/api/levels', (req, res) => {
    try {
        const data = loadData();
        const result = {
            levels: []
        };
        
        // Get main levels (Basic, Intermediate, Advanced)
        if (data.levels) {
            const mainLevels = data.levels
                .filter(level => level.active === true)
                .map(level => {
                    const levelName = level.name;
                    const exerciseTypes = [];
                    
                    // Check if translation exercises exist for this level
                    if (level.examples && level.examples.length > 0) {
                        exerciseTypes.push({
                            type: 'translation',
                            name: 'Translation',
                            available: true
                        });
                    }
                    
                    // Check if reorder exercises exist for this level
                    // Match by checking if reorder level name contains the main level name
                    if (data.reorder) {
                        const reorderLevel = data.reorder.find(rl => {
                            if (!rl.active) return false;
                            const reorderName = rl.name.toLowerCase();
                            const mainName = levelName.toLowerCase();
                            // Match if reorder name contains the main level name (e.g., "Basic Reorder" contains "Basic")
                            return reorderName.includes(mainName) || mainName.includes(reorderName.split(' ')[0]);
                        });
                        if (reorderLevel && reorderLevel.examples && reorderLevel.examples.length > 0) {
                            exerciseTypes.push({
                                type: 'reorder',
                                name: 'Reorder',
                                available: true
                            });
                        }
                    }
                    
                    // Check if complete exercises exist for this level
                    // Match by checking if complete level name contains the main level name
                    if (data.complete) {
                        const completeLevel = data.complete.find(cl => {
                            if (!cl.active) return false;
                            const completeName = cl.name.toLowerCase();
                            const mainName = levelName.toLowerCase();
                            // Match if complete name contains the main level name (e.g., "Basic Complete" contains "Basic")
                            return completeName.includes(mainName) || mainName.includes(completeName.split(' ')[0]);
                        });
                        if (completeLevel && completeLevel.examples && completeLevel.examples.length > 0) {
                            exerciseTypes.push({
                                type: 'complete',
                                name: 'Complete',
                                available: true
                            });
                        }
                    }
                    
                    return {
                        name: levelName,
                        exerciseTypes: exerciseTypes
                    };
                });
            
            result.levels = mainLevels;
        }
        
        res.json(result);
    } catch (error) {
        res.status(500).json({ error: 'Error loading levels' });
    }
});

// Get an example for a level
app.get('/api/example/:level', (req, res) => {
    try {
        const data = loadData();
        const levelName = req.params.level;
        const exerciseType = req.query.type || 'translation'; // translation, reorder, complete
        
        let levelData = null;
        let examples = [];
        
        // Find the level based on exercise type
        if (exerciseType === 'reorder' && data.reorder) {
            // Match reorder level by checking if name contains the main level name
            levelData = data.reorder.find(lvl => {
                const reorderName = lvl.name.toLowerCase();
                const mainName = levelName.toLowerCase();
                return reorderName.includes(mainName) || mainName.includes(reorderName.split(' ')[0]);
            });
        } else if (exerciseType === 'complete' && data.complete) {
            // Match complete level by checking if name contains the main level name
            levelData = data.complete.find(lvl => {
                const completeName = lvl.name.toLowerCase();
                const mainName = levelName.toLowerCase();
                return completeName.includes(mainName) || mainName.includes(completeName.split(' ')[0]);
            });
        } else if (data.levels) {
            levelData = data.levels.find(
                lvl => lvl.name.toLowerCase() === levelName.toLowerCase()
            );
        }
        
        if (!levelData) {
            return res.status(404).json({ error: 'Level not found' });
        }
        
        examples = levelData.examples || [];
        if (examples.length === 0) {
            return res.status(404).json({ error: 'No examples found' });
        }
        
        // Get example by index (for cycling through examples)
        const exampleIndex = parseInt(req.query.index) || 0;
        const example = examples[exampleIndex % examples.length];
        
        res.json({
            prompt: example.prompt,
            type: exerciseType,
            hint: example.hint || null,
            totalExamples: examples.length,
            currentIndex: exampleIndex % examples.length
        });
    } catch (error) {
        res.status(500).json({ error: 'Error loading example' });
    }
});

// Check user's translation
app.post('/api/check', (req, res) => {
    try {
        const { input, level, exerciseType, exampleIndex } = req.body;
        
        if (!input || !level) {
            return res.status(400).json({ error: 'Missing input or level' });
        }
        
        const type = exerciseType || 'translation';
        
        // Load data and find level
        const data = loadData();
        let levelData = null;
        
        if (type === 'reorder' && data.reorder) {
            // Match reorder level by checking if name contains the main level name
            levelData = data.reorder.find(lvl => {
                const reorderName = lvl.name.toLowerCase();
                const mainName = level.toLowerCase();
                return reorderName.includes(mainName) || mainName.includes(reorderName.split(' ')[0]);
            });
        } else if (type === 'complete' && data.complete) {
            // Match complete level by checking if name contains the main level name
            levelData = data.complete.find(lvl => {
                const completeName = lvl.name.toLowerCase();
                const mainName = level.toLowerCase();
                return completeName.includes(mainName) || mainName.includes(completeName.split(' ')[0]);
            });
        } else if (data.levels) {
            levelData = data.levels.find(
                lvl => lvl.name.toLowerCase() === level.toLowerCase()
            );
        }
        
        if (!levelData) {
            return res.status(404).json({ error: 'Level not found' });
        }
        
        // Get example
        const examples = levelData.examples || [];
        if (examples.length === 0) {
            return res.status(404).json({ error: 'No examples found' });
        }
        
        const idx = parseInt(exampleIndex) || 0;
        const example = examples[idx % examples.length];
        const correctAnswer = example.correct_answer;
        const mistakePatterns = example.mistake_patterns || [];
        
        const result = checkAnswer(input, correctAnswer, mistakePatterns, type);
        res.json(result);
    } catch (error) {
        res.status(500).json({ error: 'Error checking answer' });
    }
});

// Get explanation for a specific mistake
app.post('/api/mistake', (req, res) => {
    try {
        const { pattern, level, exerciseType, exampleIndex } = req.body;
        
        if (!pattern || !level) {
            return res.status(400).json({ error: 'Missing pattern or level' });
        }
        
        const type = exerciseType || 'translation';
        const data = loadData();
        let levelData = null;
        
        if (type === 'reorder' && data.reorder) {
            // Match reorder level by checking if name contains the main level name
            levelData = data.reorder.find(lvl => {
                const reorderName = lvl.name.toLowerCase();
                const mainName = level.toLowerCase();
                return reorderName.includes(mainName) || mainName.includes(reorderName.split(' ')[0]);
            });
        } else if (type === 'complete' && data.complete) {
            // Match complete level by checking if name contains the main level name
            levelData = data.complete.find(lvl => {
                const completeName = lvl.name.toLowerCase();
                const mainName = level.toLowerCase();
                return completeName.includes(mainName) || mainName.includes(completeName.split(' ')[0]);
            });
        } else if (data.levels) {
            levelData = data.levels.find(
                lvl => lvl.name.toLowerCase() === level.toLowerCase()
            );
        }
        
        if (!levelData) {
            return res.status(404).json({ error: 'Level not found' });
        }
        
        const examples = levelData.examples || [];
        const idx = parseInt(exampleIndex) || 0;
        const example = examples[idx % examples.length];
        const mistakePatterns = example.mistake_patterns || [];
        
        const mistake = mistakePatterns.find(m => 
            normalizeText(m.pattern) === normalizeText(pattern)
        );
        
        if (!mistake) {
            return res.status(404).json({ error: 'Mistake pattern not found' });
        }
        
        res.json({
            explanation: formatText(mistake.explanation),
            corrected: example.correct_answer
        });
    } catch (error) {
        res.status(500).json({ error: 'Error loading mistake explanation' });
    }
});

// Serve index.html for all non-API routes (SPA fallback)
app.get('*', (req, res) => {
    // Don't serve HTML for API routes
    if (req.path.startsWith('/api')) {
        return res.status(404).json({ error: 'API endpoint not found' });
    }
    // Serve index.html for all other routes
    res.sendFile(path.join(__dirname, '..', 'frontend', 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
    console.log(`Server accessible at http://localhost:${PORT} (local) or http://YOUR_SERVER_IP:${PORT} (remote)`);
});

