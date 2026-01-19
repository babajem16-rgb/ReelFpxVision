import React from 'react';

// This feature has been disabled/removed.
// This placeholder component prevents build errors from lingering imports.

export const PlanningModule: React.FC<any> = ({ onBack }) => {
    return (
        <div className="flex flex-col items-center justify-center min-h-[50vh] text-center p-8">
            <h2 className="text-2xl font-bold text-white mb-2">Feature Disabled</h2>
            <p className="text-gray-400 mb-6">The Script Planner module is currently unavailable.</p>
            <button 
                onClick={onBack}
                className="px-4 py-2 bg-cine-800 text-white rounded hover:bg-cine-700 transition-colors"
            >
                Return to Project
            </button>
        </div>
    );
};