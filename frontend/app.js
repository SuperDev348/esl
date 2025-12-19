const API_BASE = '/api';

let currentLevel = null;
let currentLevelObject = null;
let currentExerciseType = 'translation';
let currentExampleIndex = 0;
let availableLevels = [];

// Load levels on page load
document.addEventListener('DOMContentLoaded', () => {
    loadLevels();
    document.getElementById('back-to-levels-btn').addEventListener('click', showLevelSelection);
});

async function loadLevels() {
    try {
        const response = await fetch(`${API_BASE}/levels`);
        const data = await response.json();
        availableLevels = data.levels || [];
        displayLevels(availableLevels);
    } catch (error) {
        console.error('Error loading levels:', error);
        alert('Error loading levels. Make sure the backend server is running.');
    }
}

function displayLevels(levels) {
    const container = document.getElementById('level-buttons');
    const exerciseTypeSelection = document.getElementById('exercise-type-selection');
    container.innerHTML = '';
    exerciseTypeSelection.classList.add('hidden');
    
    // Display main levels (Basic, Intermediate, Advanced)
    levels.forEach(level => {
        const button = document.createElement('button');
        button.className = `level-btn level-btn-${level.name.toLowerCase()}`;
        button.textContent = level.name;
        button.addEventListener('click', () => showExerciseTypes(level));
        container.appendChild(button);
    });
}

function showExerciseTypes(level) {
    const levelButtons = document.getElementById('level-buttons');
    const exerciseTypeSelection = document.getElementById('exercise-type-selection');
    const exerciseTypeButtons = document.getElementById('exercise-type-buttons');
    const selectionTitle = document.getElementById('selection-title');
    
    // Hide level buttons, show exercise type selection
    levelButtons.classList.add('hidden');
    exerciseTypeSelection.classList.remove('hidden');
    selectionTitle.textContent = `Select Exercise Type for ${level.name}`;
    
    // Clear and populate exercise type buttons
    exerciseTypeButtons.innerHTML = '';
    
    level.exerciseTypes.forEach(exType => {
        const button = document.createElement('button');
        button.className = 'exercise-type-btn';
        button.textContent = exType.name;
        button.addEventListener('click', () => selectLevel(level.name, exType.type));
        exerciseTypeButtons.appendChild(button);
    });
}

function showLevelSelection() {
    const levelButtons = document.getElementById('level-buttons');
    const exerciseTypeSelection = document.getElementById('exercise-type-selection');
    const selectionTitle = document.getElementById('selection-title');
    
    levelButtons.classList.remove('hidden');
    exerciseTypeSelection.classList.add('hidden');
    selectionTitle.textContent = 'Select Your Level';
}

async function selectLevel(level, exerciseType = 'translation') {
    currentLevel = level;
    currentExerciseType = exerciseType;
    currentExampleIndex = 0;
    
    // Find and store the level object for going back
    currentLevelObject = availableLevels.find(l => l.name === level);
    
    // Hide level selection and exercise type selection, show exercise
    document.getElementById('level-selection').classList.add('hidden');
    document.getElementById('exercise-section').classList.remove('hidden');
    
    // Load example
    await loadExample(level, exerciseType, 0);
}

async function loadExample(level, exerciseType, index) {
    try {
        const response = await fetch(`${API_BASE}/example/${encodeURIComponent(level)}?type=${exerciseType}&index=${index}`);
        const data = await response.json();
        
        const promptElement = document.getElementById('prompt-text');
        
        // Update prompt title based on exercise type
        const promptTitle = document.getElementById('prompt-title');
        if (exerciseType === 'reorder') {
            promptTitle.textContent = 'Put these words in order:';
            promptElement.textContent = data.prompt;
        } else if (exerciseType === 'complete') {
            promptTitle.textContent = 'Complete the sentence:';
            promptElement.textContent = data.prompt;
        } else {
            promptTitle.textContent = 'Translate to English:';
            promptElement.textContent = data.prompt;
        }
        
        // Show hint if available
        const hintElement = document.getElementById('hint-text');
        if (data.hint && hintElement) {
            hintElement.textContent = `Hint: ${data.hint}`;
            hintElement.classList.remove('hidden');
        } else if (hintElement) {
            hintElement.classList.add('hidden');
        }
        
        // Reset UI
        document.getElementById('user-input').value = '';
        document.getElementById('result-area').classList.add('hidden');
        document.getElementById('next-btn').classList.add('hidden');
        document.getElementById('mistake-selection').classList.add('hidden');
        document.getElementById('submit-btn').disabled = false;
        
        // Focus on input
        document.getElementById('user-input').focus();
    } catch (error) {
        console.error('Error loading example:', error);
        alert('Error loading example. Please try again.');
    }
}

document.getElementById('submit-btn').addEventListener('click', submitAnswer);
document.getElementById('user-input').addEventListener('keypress', (e) => {
    if (e.key === 'Enter' && e.ctrlKey) {
        submitAnswer();
    }
});

async function submitAnswer() {
    const userInput = document.getElementById('user-input').value.trim();
    
    if (!userInput) {
        alert('Please enter your answer.');
        return;
    }
    
    const submitBtn = document.getElementById('submit-btn');
    submitBtn.disabled = true;
    
    try {
        const response = await fetch(`${API_BASE}/check`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                input: userInput,
                level: currentLevel,
                exerciseType: currentExerciseType,
                exampleIndex: currentExampleIndex
            })
        });
        
        const result = await response.json();
        displayResult(result);
    } catch (error) {
        console.error('Error checking answer:', error);
        alert('Error checking your answer. Please try again.');
        submitBtn.disabled = false;
    }
}

function displayResult(result) {
    const resultArea = document.getElementById('result-area');
    resultArea.classList.remove('hidden');
    
    // Hide mistake selection if it was shown
    document.getElementById('mistake-selection').classList.add('hidden');
    
    if (result.status === 'correct') {
        resultArea.className = 'result-area result-correct';
        resultArea.innerHTML = `
            <div class="result-message">✓ ${result.message}</div>
        `;
        document.getElementById('next-btn').classList.remove('hidden');
    } else if (result.status === 'multiple_mistakes') {
        // Show mistake selection UI
        resultArea.className = 'result-area result-incorrect';
        resultArea.innerHTML = `
            <div class="result-message">✗ Not quite right</div>
            <div class="corrected-text">Correct: ${result.corrected}</div>
            <div class="explanation">
                <strong>Multiple mistakes detected. Choose which one you'd like to focus on:</strong>
            </div>
        `;
        
        // Display mistake selection buttons
        const mistakeSelection = document.getElementById('mistake-selection');
        mistakeSelection.classList.remove('hidden');
        mistakeSelection.innerHTML = '';
        
        result.mistakes.forEach((mistake, index) => {
            const button = document.createElement('button');
            button.className = 'mistake-btn';
            button.textContent = `Mistake ${index + 1}: "${mistake.pattern}"`;
            button.addEventListener('click', () => showMistakeExplanation(mistake, result.corrected));
            mistakeSelection.appendChild(button);
        });
    } else {
        resultArea.className = 'result-area result-incorrect';
        resultArea.innerHTML = `
            <div class="result-message">✗ Not quite right</div>
            <div class="corrected-text">Correct: ${result.corrected}</div>
            <div class="explanation">
                <strong>Why?</strong><br>
                ${result.explanation}
            </div>
        `;
        document.getElementById('next-btn').classList.remove('hidden');
    }
}

async function showMistakeExplanation(mistake, correctAnswer) {
    try {
        const response = await fetch(`${API_BASE}/mistake`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                pattern: mistake.pattern,
                level: currentLevel,
                exerciseType: currentExerciseType,
                exampleIndex: currentExampleIndex
            })
        });
        
        const data = await response.json();
        
        // Update result area with selected mistake explanation
        const resultArea = document.getElementById('result-area');
        resultArea.innerHTML = `
            <div class="result-message">✗ Not quite right</div>
            <div class="corrected-text">Correct: ${data.corrected}</div>
            <div class="explanation">
                <strong>Why?</strong><br>
                ${data.explanation}
            </div>
        `;
        
        // Hide mistake selection
        document.getElementById('mistake-selection').classList.add('hidden');
        
        // Show next button
        document.getElementById('next-btn').classList.remove('hidden');
    } catch (error) {
        console.error('Error loading mistake explanation:', error);
        alert('Error loading explanation. Please try again.');
    }
}

document.getElementById('next-btn').addEventListener('click', () => {
    if (currentLevel) {
        currentExampleIndex++;
        loadExample(currentLevel, currentExerciseType, currentExampleIndex);
    }
});

function goBackToLevels() {
    // Go back to exercise type selection (one level up), not all the way to top
    if (currentLevelObject) {
        document.getElementById('level-selection').classList.remove('hidden');
        document.getElementById('exercise-section').classList.add('hidden');
        showExerciseTypes(currentLevelObject);
    } else {
        // Fallback: go all the way back to level selection
        document.getElementById('level-selection').classList.remove('hidden');
        document.getElementById('exercise-section').classList.add('hidden');
        showLevelSelection();
        currentLevel = null;
        currentExerciseType = 'translation';
    }
}

document.getElementById('back-btn').addEventListener('click', goBackToLevels);

