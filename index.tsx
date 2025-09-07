/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {GoogleGenAI, Type} from '@google/genai';
import markdownit from 'markdown-it';
import {sanitizeHtml} from 'safevalues';
import {setElementInnerHtml} from 'safevalues/dom';

// --- Type Definitions ---
interface MarkdownItInstance {
  render: (markdown: string) => string;
}
interface HistoryItem {
  id: number; // Use timestamp for simplicity and sorting
  prompt?: string | null;
  writing: string;
  feedback: Record<string, string>;
}

const md: MarkdownItInstance = (
  markdownit as unknown as () => MarkdownItInstance
)();

// --- Local Storage Keys ---
const PROMPT_HISTORY_KEY = 'prompt-history';
const ANALYZE_HISTORY_KEY = 'analyze-history';

// --- DOM Element References ---

// Mode Switching
const modePromptBtn = document.getElementById(
  'mode-prompt-btn'
) as HTMLButtonElement;
const modeAnalyzeBtn = document.getElementById(
  'mode-analyze-btn'
) as HTMLButtonElement;
const promptPracticeMode = document.getElementById(
  'prompt-practice-mode'
) as HTMLDivElement;
const analyzeWritingMode = document.getElementById(
  'analyze-writing-mode'
) as HTMLDivElement;

// Prompt Practice Mode Elements
const promptTextElement = document.getElementById(
  'prompt-text'
) as HTMLDivElement;
const newPromptButton = document.getElementById(
  'new-prompt-btn'
) as HTMLButtonElement;
const writingArea = document.getElementById(
  'writing-area'
) as HTMLTextAreaElement;
const analyzePromptButton = document.getElementById(
  'analyze-prompt-btn'
) as HTMLButtonElement;
const feedbackContainer = document.getElementById(
  'feedback-container'
) as HTMLElement;
const feedbackOutput = document.getElementById(
  'feedback-output'
) as HTMLDivElement;
const progressReportContainer = document.getElementById(
  'progress-report-container'
) as HTMLDivElement;
const viewPromptHistoryBtn = document.getElementById(
  'view-prompt-history-btn'
) as HTMLButtonElement;

// Analyze Own Writing Mode Elements
const ownWritingArea = document.getElementById(
  'own-writing-area'
) as HTMLTextAreaElement;
const analyzeOwnWritingBtn = document.getElementById(
  'analyze-own-writing-btn'
) as HTMLButtonElement;
const ownFeedbackContainer = document.getElementById(
  'own-feedback-container'
) as HTMLElement;
const ownFeedbackOutput = document.getElementById(
  'own-feedback-output'
) as HTMLDivElement;
const ownProgressReportContainer = document.getElementById(
  'own-progress-report-container'
) as HTMLDivElement;
const viewAnalyzeHistoryBtn = document.getElementById(
  'view-analyze-history-btn'
) as HTMLButtonElement;

// History Modal Elements
const promptHistoryModal = document.getElementById(
  'prompt-history-modal'
) as HTMLDialogElement;
const analyzeHistoryModal = document.getElementById(
  'analyze-history-modal'
) as HTMLDialogElement;

// --- API Initialization ---
const ai = new GoogleGenAI({apiKey: process.env.API_KEY});

// --- UI Utility Functions ---
function setButtonLoading(
  button: HTMLButtonElement,
  isLoading: boolean,
  text: string
) {
  button.disabled = isLoading;
  if (isLoading) {
    setElementInnerHtml(
      button,
      sanitizeHtml(`<div class="spinner"></div> <span>${text}...</span>`)
    );
  } else {
    button.textContent = String(text).replace(/<[^>]*>/g, '');
  }
}
function displayError(element: HTMLElement, message: string) {
  const sanitizedMessage = sanitizeHtml(`
    <p style="color: var(--error-color); font-weight: bold;">An error occurred: ${message}</p>
    <p>Please try again. If the problem persists, the API key may be invalid or the service may be unavailable.</p>
  `);
  setElementInnerHtml(element, sanitizedMessage);
}
function renderFeedback(
  feedback: Record<string, string>,
  element: HTMLDivElement
) {
  const feedbackHtml = `
    <h3>Clarity & Structure</h3>
    ${md.render(feedback.clarity)}
    <h3>Reasoning & Evidence</h3>
    ${md.render(feedback.reasoning)}
    <h3>Alternative Perspectives</h3>
    ${md.render(feedback.perspectives)}
    <h3>Depth of Analysis</h3>
    ${md.render(feedback.depth)}
    <h3>Summary & Key Takeaway</h3>
    ${md.render(feedback.summary)}
  `;
  setElementInnerHtml(element, sanitizeHtml(feedbackHtml));
}

// --- Local Storage Functions ---
function getHistory(key: string): HistoryItem[] {
  try {
    const data = localStorage.getItem(key);
    return data ? JSON.parse(data) : [];
  } catch (e) {
    console.error('Failed to parse history from localStorage', e);
    return [];
  }
}
function saveHistory(key: string, history: HistoryItem[]): void {
  localStorage.setItem(key, JSON.stringify(history));
}
function addToHistory(key: string, item: Omit<HistoryItem, 'id'>) {
  const history = getHistory(key);
  const newItem: HistoryItem = {...item, id: Date.now()};
  const updatedHistory = [newItem, ...history].slice(0, 50); // Keep last 50
  saveHistory(key, updatedHistory);
}
function clearHistory(key: string) {
  localStorage.removeItem(key);
}

// --- Core API Functions ---
async function getNewPrompt() {
  setButtonLoading(newPromptButton, true, 'Generating');
  setElementInnerHtml(
    promptTextElement,
    sanitizeHtml('<p>Generating a new prompt...</p>')
  );
  feedbackContainer.classList.add('hidden');
  progressReportContainer.innerHTML = '';
  progressReportContainer.classList.remove('progress-report');
  writingArea.value = '';

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents:
        'Generate a simple and clear critical thinking writing prompt suitable for a beginner. Format the prompt using markdown. The prompt should be easy to follow and break down the task for the user, perhaps using a list or bold text for key questions. Avoid complex scenarios or abstract concepts.',
    });
    const promptHtml = md.render(response.text);
    setElementInnerHtml(promptTextElement, sanitizeHtml(promptHtml));
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    displayError(promptTextElement, errorMessage);
  } finally {
    setButtonLoading(newPromptButton, false, 'New Prompt');
  }
}
async function getAnalysis(
  content: {prompt?: string | null; writing: string},
  button: HTMLButtonElement,
  outputElement: HTMLDivElement
): Promise<Record<string, string> | null> {
  const {prompt, writing} = content;
  const originalButtonText = button.textContent || 'Analyze';

  setButtonLoading(button, true, 'Analyzing');
  outputElement.innerHTML =
    '<div class="spinner" style="margin: 20px auto;"></div><p style="text-align: center;">Analyzing your writing...</p>';

  const systemInstruction =
    "You are a writing coach specializing in critical thinking. Analyze the user's response. Provide easy to follow constructive, specific, and encouraging feedback and make sure to add specific action steps for the user to implement. Focus on the structure of the argument, the use of evidence, the consideration of alternative viewpoints, and the clarity of the writing. Evaluate the response based on the principles of critical thinking. Use simple language. Whenever the user has done a good job in writing, keep the analysis short and acknowledge the strengths and only provide action steps when required. Format your feedback in markdown.";

  const apiContents = prompt
    ? `PROMPT:\n${prompt}\n\nUSER'S RESPONSE:\n${writing}`
    : `USER'S WRITING:\n${writing}`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: apiContents,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            clarity: {
              type: Type.STRING,
              description:
                'Feedback on the clarity, conciseness, and structure. Use markdown.',
            },
            reasoning: {
              type: Type.STRING,
              description:
                'Feedback on logical reasoning and evidence. Use markdown.',
            },
            perspectives: {
              type: Type.STRING,
              description:
                'Feedback on considering alternative perspectives. Use markdown.',
            },
            depth: {
              type: Type.STRING,
              description: 'Feedback on the depth of analysis. Use markdown.',
            },
            summary: {
              type: Type.STRING,
              description:
                'A brief overall summary and key takeaway. Use markdown.',
            },
          },
        },
      },
    });

    const feedbackData = JSON.parse(response.text) as Record<string, string>;
    renderFeedback(feedbackData, outputElement);
    return feedbackData;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    displayError(outputElement, errorMessage);
    return null;
  } finally {
    setButtonLoading(button, false, originalButtonText);
  }
}
async function getComparisonAnalysis(
  previousFeedback: Record<string, string>,
  currentFeedback: Record<string, string>
): Promise<string | null> {
  const prompt = `You are an encouraging writing coach. A user has submitted a new piece of writing. Below is the feedback from their PREVIOUS writing session and their CURRENT writing session.
  
  Your task is to write a short "Progress Report" directly to the user.
  - Briefly highlight one or two specific areas where they've improved, based on the changes in feedback.
  - Offer positive reinforcement for their effort.
  - Suggest one key area to focus on for their next writing session.
  
  Keep your report concise, motivational, and easy to understand. Format the response using markdown.
  
  ---
  PREVIOUS FEEDBACK:
  ${JSON.stringify(previousFeedback, null, 2)}
  ---
  CURRENT FEEDBACK:
  ${JSON.stringify(currentFeedback, null, 2)}
  ---
  `;
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
    });
    return response.text;
  } catch (error) {
    console.error('Error getting comparison analysis:', error);
    return null; // Fail silently, don't show an error to the user for this part.
  }
}
// --- History Modal Logic ---
function renderHistoryDetail(
  modal: HTMLDialogElement,
  item: HistoryItem | null
) {
  const detailContent = modal.querySelector(
    '.history-detail-content'
  ) as HTMLDivElement;
  const placeholder = modal.querySelector(
    '.history-detail-placeholder'
  ) as HTMLDivElement;

  if (!item) {
    detailContent.classList.add('hidden');
    placeholder.classList.remove('hidden');
    return;
  }

  placeholder.classList.add('hidden');
  detailContent.classList.remove('hidden');

  let detailHtml = '';
  if (item.prompt) {
    detailHtml += `<h3>Prompt</h3>${md.render(item.prompt)}`;
  }
  detailHtml += `<h3>Your Writing</h3><div class="history-detail-writing">${item.writing}</div>`;
  detailHtml += `<h3>Analysis</h3>`;

  setElementInnerHtml(detailContent, sanitizeHtml(detailHtml));
  const analysisContainer = document.createElement('div');
  renderFeedback(item.feedback, analysisContainer);
  detailContent.appendChild(analysisContainer);
}

function renderHistoryList(
  modal: HTMLDialogElement,
  historyKey: string,
  history: HistoryItem[]
) {
  const listEl = modal.querySelector('.history-list') as HTMLUListElement;
  listEl.innerHTML = '';
  renderHistoryDetail(modal, null); // Reset detail view

  if (history.length === 0) {
    listEl.innerHTML = '<li class="history-item-none">No history yet.</li>';
    return;
  }

  history.forEach(item => {
    const li = document.createElement('li');
    li.className = 'history-item';
    li.dataset.historyId = String(item.id);
    const date = new Date(item.id).toLocaleString();
    const preview = item.writing.substring(0, 50) + '...';

    setElementInnerHtml(
      li,
      sanitizeHtml(
        `<div class="history-item-date">${date}</div><div class="history-item-preview">${preview}</div>`
      )
    );
    listEl.appendChild(li);
  });
}

function setupHistoryModal(
  modal: HTMLDialogElement,
  historyKey: string
) {
  const listEl = modal.querySelector('.history-list') as HTMLUListElement;
  listEl.addEventListener('click', e => {
    const target = e.target as HTMLElement;
    const itemEl = target.closest<HTMLElement>('.history-item');
    if (!itemEl) return;

    // Update active state
    listEl
      .querySelectorAll('.history-item')
      .forEach(el => el.classList.remove('active'));
    itemEl.classList.add('active');

    const history = getHistory(historyKey);
    const historyId = Number(itemEl.dataset.historyId);
    const selectedItem = history.find(item => item.id === historyId);
    if (selectedItem) {
      renderHistoryDetail(modal, selectedItem);
    }
  });

  modal
    .querySelector('.close-btn')
    ?.addEventListener('click', () => modal.close());

  modal
    .querySelector('.clear-history-btn')
    ?.addEventListener('click', () => {
      if (
        confirm('Are you sure you want to permanently delete this history?')
      ) {
        clearHistory(historyKey);
        renderHistoryList(modal, historyKey, []);
      }
    });

  modal.addEventListener('close', () => renderHistoryDetail(modal, null));
}

function openHistoryModal(modal: HTMLDialogElement, historyKey: string) {
  const history = getHistory(historyKey);
  renderHistoryList(modal, historyKey, history);
  modal.showModal();
}

// --- Event Handlers & Mode Switching ---
function switchMode(mode: 'prompt' | 'analyze') {
  feedbackContainer.classList.add('hidden');
  ownFeedbackContainer.classList.add('hidden');
  if (mode === 'prompt') {
    promptPracticeMode.classList.remove('hidden');
    analyzeWritingMode.classList.add('hidden');
    modePromptBtn.classList.add('active');
    modeAnalyzeBtn.classList.remove('active');
  } else {
    promptPracticeMode.classList.add('hidden');
    analyzeWritingMode.classList.remove('hidden');
    modePromptBtn.classList.remove('active');
    modeAnalyzeBtn.classList.add('active');
  }
}
modePromptBtn.addEventListener('click', () => switchMode('prompt'));
modeAnalyzeBtn.addEventListener('click', () => switchMode('analyze'));

newPromptButton.addEventListener('click', getNewPrompt);

analyzePromptButton.addEventListener('click', async () => {
  const writing = writingArea.value;
  if (writing.trim().length < 20) {
    alert('Please write at least 20 characters before analyzing.');
    return;
  }
  feedbackContainer.classList.remove('hidden');
  progressReportContainer.innerHTML = '';
  progressReportContainer.classList.remove('progress-report');

  const prompt = promptTextElement.textContent;
  const feedback = await getAnalysis(
    {prompt, writing},
    analyzePromptButton,
    feedbackOutput
  );

  if (feedback) {
    const history = getHistory(PROMPT_HISTORY_KEY);
    if (history.length > 0) {
      const previousFeedback = history[0].feedback;
      setElementInnerHtml(
        progressReportContainer,
        sanitizeHtml('<h3>Progress Report</h3><p>Comparing to your last response...</p>')
      );
      progressReportContainer.classList.add('progress-report');

      const comparisonText = await getComparisonAnalysis(
        previousFeedback,
        feedback
      );
      if (comparisonText) {
        const progressHtml = `<h3>Progress Report</h3>${md.render(
          comparisonText
        )}`;
        setElementInnerHtml(progressReportContainer, sanitizeHtml(progressHtml));
      } else {
        progressReportContainer.innerHTML = ''; // Clear on error
        progressReportContainer.classList.remove('progress-report');
      }
    }
    addToHistory(PROMPT_HISTORY_KEY, {prompt, writing, feedback});
  }
});
analyzeOwnWritingBtn.addEventListener('click', async () => {
  const writing = ownWritingArea.value;
  if (writing.trim().length < 20) {
    alert('Please write at least 20 characters before analyzing.');
    return;
  }
  ownFeedbackContainer.classList.remove('hidden');
  ownProgressReportContainer.innerHTML = '';
  ownProgressReportContainer.classList.remove('progress-report');

  const feedback = await getAnalysis(
    {writing},
    analyzeOwnWritingBtn,
    ownFeedbackOutput
  );

  if (feedback) {
    const history = getHistory(ANALYZE_HISTORY_KEY);
    if (history.length > 0) {
      const previousFeedback = history[0].feedback;
      setElementInnerHtml(
        ownProgressReportContainer,
        sanitizeHtml('<h3>Progress Report</h3><p>Comparing to your last response...</p>')
      );
      ownProgressReportContainer.classList.add('progress-report');

      const comparisonText = await getComparisonAnalysis(
        previousFeedback,
        feedback
      );
      if (comparisonText) {
        const progressHtml = `<h3>Progress Report</h3>${md.render(
          comparisonText
        )}`;
        setElementInnerHtml(
          ownProgressReportContainer,
          sanitizeHtml(progressHtml)
        );
      } else {
        ownProgressReportContainer.innerHTML = ''; // Clear on error
        ownProgressReportContainer.classList.remove('progress-report');
      }
    }
    addToHistory(ANALYZE_HISTORY_KEY, {writing, feedback});
  }
});

viewPromptHistoryBtn.addEventListener('click', () =>
  openHistoryModal(promptHistoryModal, PROMPT_HISTORY_KEY)
);
viewAnalyzeHistoryBtn.addEventListener('click', () =>
  openHistoryModal(analyzeHistoryModal, ANALYZE_HISTORY_KEY)
);

// --- Initial Load ---
document.addEventListener('DOMContentLoaded', () => {
  switchMode('prompt');
  getNewPrompt();
  setupHistoryModal(promptHistoryModal, PROMPT_HISTORY_KEY);
  setupHistoryModal(analyzeHistoryModal, ANALYZE_HISTORY_KEY);
});

export {};
